// The prompt of a call that takes the person's messages while it works: the first prompt, then,
// each time a turn ends, the messages queued meanwhile as the next turn of the same session. The
// input closes when a turn ends with nothing queued, which ends the call as a plain prompt would.
import type { Options, Query, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { personMessage, type ModelRun, type TurnInbox } from '@factory/core';

function user(text: string): SDKUserMessage {
  return { type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null };
}

export class TurnInput {
  private ended = 0;
  private closed = false;
  private waiters: (() => void)[] = [];
  private readonly prompt: string;
  private readonly inbox: TurnInbox;
  constructor(prompt: string, inbox: TurnInbox) {
    this.prompt = prompt;
    this.inbox = inbox;
  }

  /** A turn ended (the SDK sent its result): queued messages go next, or the input closes. */
  turnEnded(): void {
    this.ended++;
    this.wake();
  }
  /** The call is over: stop waiting, so the generator returns. */
  close(): void {
    this.closed = true;
    this.wake();
  }
  private wake(): void {
    for (const waiter of this.waiters.splice(0)) waiter();
  }

  async *messages(): AsyncGenerator<SDKUserMessage, void> {
    yield user(this.prompt);
    let seen = 0;
    for (;;) {
      while (this.ended <= seen && !this.closed) await new Promise<void>((r) => this.waiters.push(r));
      if (this.closed) return;
      seen = this.ended;
      const queued = this.inbox.take();
      if (!queued.length) return;
      yield user(personMessage(queued));
    }
  }
}

type QueryFn = (args: { prompt: string | AsyncIterable<SDKUserMessage>; options: Options }) => Query;

/**
 * Starts the SDK query for `request`: a plain prompt, or with an inbox a streamed one whose turns
 * follow the person's messages, with "now" wired to the query's interrupt. Call `turnEnded` on each
 * result and `close` when the call is over.
 */
export function openQuery(query: QueryFn, request: ModelRun, options: Options) {
  if (!request.inbox) {
    const run = query({ prompt: request.prompt, options });
    return { run, turnEnded: () => undefined, close: () => undefined };
  }
  const input = new TurnInput(request.prompt, request.inbox);
  const run = query({ prompt: input.messages(), options });
  // Test doubles may return a bare generator without the control methods.
  const detach =
    typeof run.interrupt === 'function'
      ? request.inbox.attach(async () => void (await run.interrupt()))
      : () => undefined;
  return {
    run,
    turnEnded: () => input.turnEnded(),
    close: () => {
      detach();
      input.close();
    },
  };
}
