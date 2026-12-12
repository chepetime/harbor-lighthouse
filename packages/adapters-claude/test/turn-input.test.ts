// The person's messages to a working call, with a fake streaming SDK query: no model is called.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { personMessage, type ModelRun, type TurnInbox } from '@factory/core';
import { ClaudeAgentRunner } from '../src/index.ts';

type Query = NonNullable<ConstructorParameters<typeof ClaudeAgentRunner>[0]>['query'];
const request: ModelRun = {
  step: 'agent',
  model: 'claude-sonnet-5-5',
  effort: 'low',
  systemPrompt: '',
  prompt: 'fix the bug',
  tools: 'none',
};

/** Reads the streamed prompt; answers each user message with one turn whose cost adds 0.1. */
function streaming(heard: string[], onTurn?: (turn: number) => void | Promise<void>) {
  const calls = { interrupted: 0 };
  const query = ((args: { prompt: AsyncIterable<{ message: { content: string } }> | string }) => {
    assert.notEqual(typeof args.prompt, 'string', 'a call with an inbox streams its prompt');
    const gen = (async function* () {
      let turn = 0;
      for await (const m of args.prompt as AsyncIterable<{ message: { content: string } }>) {
        heard.push(m.message.content);
        turn++;
        await onTurn?.(turn);
        yield { type: 'assistant', message: { content: [{ type: 'text', text: `turn ${turn}` }] } };
        yield {
          type: 'result',
          subtype: 'success',
          is_error: false,
          result: `turn ${turn}`,
          total_cost_usd: turn / 10,
        };
      }
    })();
    return Object.assign(gen, { interrupt: async () => void calls.interrupted++ });
  }) as unknown as Query;
  return { query, calls };
}

function inbox(queued: string[] = []) {
  let interrupt: (() => Promise<void>) | undefined;
  const box: TurnInbox = {
    take: () => queued.splice(0),
    attach: (fn) => ((interrupt = fn), () => (interrupt = undefined)),
  };
  return { box, queued, interrupt: () => interrupt?.() };
}

test('messages queued during a turn go in as the next turn, and the latest cumulative cost counts', async () => {
  const heard: string[] = [];
  const { box, queued } = inbox();
  const { query } = streaming(heard, (turn) => {
    if (turn === 1) queued.push('also update the README', 'and the changelog');
  });
  const result = await new ClaudeAgentRunner({ query }).run({ ...request, inbox: box });
  assert.deepEqual(heard, ['fix the bug', personMessage(['also update the README', 'and the changelog'])]);
  assert.equal(result.text, 'turn 2');
  assert.equal(result.costUsd, 0.2);
  assert.deepEqual(queued, []);
});

test('with nothing queued the input closes after the first turn, as a plain prompt would', async () => {
  const heard: string[] = [];
  const result = await new ClaudeAgentRunner({ query: streaming(heard).query }).run({
    ...request,
    inbox: inbox().box,
  });
  assert.deepEqual(heard, ['fix the bug']);
  assert.equal(result.text, 'turn 1');
});

test('"now" interrupts the running turn through the attached handle, and the handle goes when the call ends', async () => {
  const heard: string[] = [];
  const box = inbox();
  let interruptedDuring = 0;
  const { query, calls } = streaming(heard, async (turn) => {
    if (turn !== 1) return;
    box.queued.push('stop, use the other API');
    await box.interrupt();
    interruptedDuring = calls.interrupted;
  });
  await new ClaudeAgentRunner({ query }).run({ ...request, inbox: box.box });
  assert.equal(interruptedDuring, 1);
  assert.equal(heard[1], personMessage(['stop, use the other API']));
  assert.equal(await box.interrupt(), undefined, 'detached once the call ended');
  assert.equal(calls.interrupted, 1);
});

test('personMessage reads one message plainly and numbers several', () => {
  assert.equal(personMessage(['hi']), 'The person sent you a message while you worked:\n\nhi');
  assert.match(personMessage(['a', 'b']), /2 messages while you worked, oldest first:\n\n1\. a\n\n2\. b$/);
});
