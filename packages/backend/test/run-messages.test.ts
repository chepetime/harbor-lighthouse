import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { storageFor } from '@factory/adapters-data';
import { UserSettings, personMessage, type ModelRun, type ModelRunner, type TaskRecord } from '@factory/core';
import { Conflict } from '../src/conflict.ts';
import { RunExecutor } from '../src/run-executor.ts';
import { QUEUE_LIMIT, RunMessages } from '../src/run-messages.ts';
import { deliverLeftover, removeRunMessage, sendRunMessage } from '../src/service-messages.ts';
import type { RunRecord } from '../src/run-record.ts';
import type { BackendService } from '../src/service.ts';

const ID = '11111111-1111-4111-8111-111111111111';
const KEY = `demo/${ID}`;

test('the queue keeps order, takes back unreceived messages, caps its length, and interrupts only a live turn', async () => {
  const messages = new RunMessages();
  const a = messages.enqueue(KEY, 'first');
  messages.enqueue(KEY, 'second');
  assert.deepEqual(
    messages.queued(KEY).map((m) => m.text),
    ['first', 'second'],
  );
  assert.equal(messages.remove(KEY, a.id), true);
  assert.equal(messages.remove(KEY, a.id), false);
  const heard: string[][] = [];
  const inbox = messages.inbox(KEY, (taken) => heard.push(taken.map((m) => m.text)));
  assert.deepEqual(inbox.take(), ['second']);
  assert.deepEqual(inbox.take(), []);
  assert.deepEqual(heard, [['second']], 'an empty take is not reported');

  assert.equal(await messages.interrupt(KEY), false);
  let interrupted = 0;
  const detach = inbox.attach(async () => void interrupted++);
  assert.equal(messages.interruptible(KEY), true);
  assert.equal(await messages.interrupt(KEY), true);
  detach();
  assert.equal(messages.interruptible(KEY), false);
  assert.equal(interrupted, 1);

  for (let i = 0; i < QUEUE_LIMIT; i++) messages.enqueue(KEY, `m${i}`);
  assert.throws(() => messages.enqueue(KEY, 'one too many'), /At most/);
});

async function executorFixture(t: TestContext, agentCalls: (runner: ModelRunner) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'factory-messages-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'demo', 'tasks', ID, 'runs', ID);
  await mkdir(dir, { recursive: true });
  const record: RunRecord = {
    id: ID,
    project: 'demo',
    task_id: ID,
    action: 'check',
    command: { project: 'demo', id: ID, action: 'check' } as RunRecord['command'],
    label: 'Check',
    state: 'queued',
    created_at: new Date().toISOString(),
  };
  const storage = storageFor(root);
  await storage.writeDocument(join(dir, 'run.json'), { ...record, owner_generation: 1 });
  const task = { id: ID, project: 'demo', stage: 'queued', events: [] } as unknown as TaskRecord;
  const requests: ModelRun[] = [];
  const leftovers: string[] = [];
  const executor = new RunExecutor({
    storage,
    tasks: {
      read: async () => task,
      write: async () => undefined,
      taskPath: () => join(root, 'demo', 'tasks', ID, 'task.json'),
    },
    traces: {} as never,
    taskTraces: { start: async () => undefined, end: async () => undefined } as never,
    memory: { recording: (_p: string, _r: string, runner: unknown) => runner } as never,
    user: { get: async () => UserSettings.parse({}) },
    runner: () => ({
      run: async (request) => {
        requests.push(request);
        return { text: 'ok', costUsd: 0 };
      },
    }),
    driver: (_log, runner) =>
      ({
        deps: { shell: { runShell: async () => ({}) } },
        check: async () => {
          await agentCalls(runner);
          return { stage: 'awaiting-approval' };
        },
      }) as never,
    stopRequested: () => false,
    receipt: async () => undefined,
    kick: () => undefined,
    leftover: (project, id, runId) => leftovers.push(`${project}/${id}/${runId}`),
    generation: 1,
  });
  const run = async () => {
    await executor.run(record.command, { ...record, owner_generation: 1 }, dir, () => undefined);
    return (await storage.readDocument(join(dir, 'run.json'))) as RunRecord;
  };
  return { executor, run, requests, leftovers };
}

test("the agent's next turn reads messages queued meanwhile, other steps never do, and what is left over at the end goes to a reply", async (t) => {
  const call = (step: string, prompt: string): ModelRun => ({
    step,
    model: 'claude-sonnet-5-5',
    effort: 'low',
    systemPrompt: '',
    prompt,
    tools: 'none',
  });
  let fx!: Awaited<ReturnType<typeof executorFixture>>;
  fx = await executorFixture(t, async (runner) => {
    fx.executor.messages.enqueue(KEY, 'use the v2 API');
    await runner.run(call('classifier', 'classify'));
    await runner.run(call('agent', 'start'));
    fx.executor.messages.enqueue(KEY, 'and add a test');
    await runner.run(call('agent', 'fix the check'));
    fx.executor.messages.enqueue(KEY, 'one more thing');
  });
  const finished = await fx.run();
  assert.equal(finished.error, undefined);
  const [classifier, first, second] = fx.requests;
  assert.equal(classifier!.prompt, 'classify');
  assert.equal(classifier!.inbox, undefined, 'only agent turns read the person');
  assert.equal(first!.prompt, `start\n\n${personMessage(['use the v2 API'])}`);
  assert.ok(first!.inbox, 'an agent turn can take later messages');
  assert.equal(second!.prompt, `fix the check\n\n${personMessage(['and add a test'])}`);
  const session = await fx.executor.session('demo', ID);
  assert.deepEqual(
    session.entries.filter((e) => e.kind === 'user').map((e) => e.text),
    ['use the v2 API', 'and add a test'],
  );
  assert.deepEqual(
    session.queued.map((m) => m.text),
    ['one more thing'],
  );
  assert.deepEqual(fx.leftovers, [`${KEY}/${ID}`]);
});

function stubService(scheduled: boolean, interruptible: boolean) {
  const messages = new RunMessages();
  if (interruptible) messages.inbox(KEY, () => undefined).attach(async () => undefined);
  const calls: string[] = [];
  const s = {
    dispatcher: { accepting: true, completion: () => Promise.resolve() },
    tasks: { read: async () => ({}) },
    isScheduled: () => scheduled,
    executor: { messages },
    start: async (command: { action: string; note?: string }) => {
      calls.push(`start ${command.action}: ${command.note}`);
      if (command.note === 'refused') throw new Conflict('no reply now');
      return {};
    },
    stopRun: async () => void calls.push('stop'),
  };
  return { s: s as unknown as BackendService, messages, calls };
}

test('sending queues while the run works, "now" interrupts a live turn or else stops the run, and an ended run takes a reply', async () => {
  const send = (s: BackendService, text: string, now = false) =>
    sendRunMessage(s, { project: 'demo', id: ID, text, now });

  const working = stubService(true, true);
  assert.equal((await send(working.s, 'queue me')).delivery, 'queued');
  const sent = await send(working.s, 'go now', true);
  assert.equal(sent.delivery, 'interrupted');
  assert.deepEqual(
    sent.queued.map((m) => m.text),
    ['queue me', 'go now'],
  );
  assert.deepEqual(working.calls, []);

  const checking = stubService(true, false);
  assert.equal((await send(checking.s, 'stop the checks', true)).delivery, 'stopped');
  assert.deepEqual(checking.calls, ['stop']);

  const ended = stubService(false, false);
  assert.equal((await send(ended.s, 'one more change')).delivery, 'replied');
  assert.deepEqual(ended.calls, ['start revise: one more change']);

  await assert.rejects(send(working.s, '   '));
  const id = working.messages.queued(KEY)[0]!.id;
  assert.deepEqual(
    removeRunMessage(working.s, { project: 'demo', id: ID, message: id }).queued.map((m) => m.text),
    ['go now'],
  );
  assert.throws(
    () => removeRunMessage(working.s, { project: 'demo', id: ID, message: id }),
    /already received/,
  );
});

test('leftover messages start one reply, and stay queued when the task takes no reply', async () => {
  const ok = stubService(false, false);
  ok.messages.enqueue(KEY, 'a');
  ok.messages.enqueue(KEY, 'b');
  await deliverLeftover(ok.s, 'demo', ID, ID);
  assert.deepEqual(ok.calls, ['start revise: a\n\nb']);
  assert.deepEqual(ok.messages.queued(KEY), []);

  const refused = stubService(false, false);
  refused.messages.enqueue(KEY, 'refused');
  await deliverLeftover(refused.s, 'demo', ID, ID);
  assert.deepEqual(
    refused.messages.queued(KEY).map((m) => m.text),
    ['refused'],
  );
});
