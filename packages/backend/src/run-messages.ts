// Messages the person types while a task's run works, per task, until an agent turn takes them.
// They reach the agent at the first of: the end of its current turn (a provider that streams
// input), the start of its next turn in the same run, or a reply started once the run ends. Held in
// memory: a backend restart drains its runs, and with them anything still queued.
import { randomUUID } from 'node:crypto';
import type { TurnInbox } from '@factory/core';

export interface QueuedMessage {
  id: string;
  text: string;
  at: string;
}

/** Longest message; the composer's own limit is lower. */
export const MESSAGE_LIMIT = 20_000;
/** Most messages waiting for one task. */
export const QUEUE_LIMIT = 20;

export class RunMessages {
  private readonly queues = new Map<string, QueuedMessage[]>();
  private readonly interrupts = new Map<string, () => Promise<void>>();

  /** What waits for the task's agent, oldest first. */
  queued(task: string): QueuedMessage[] {
    return [...(this.queues.get(task) ?? [])];
  }
  enqueue(task: string, text: string, at = new Date().toISOString()): QueuedMessage {
    const queue = this.queues.get(task) ?? [];
    if (queue.length >= QUEUE_LIMIT)
      throw new Error(`At most ${QUEUE_LIMIT} messages can wait for the agent`);
    const message = { id: randomUUID(), text: text.slice(0, MESSAGE_LIMIT), at };
    this.queues.set(task, [...queue, message]);
    return message;
  }
  /** Takes back a message the agent has not taken yet; false when it already went. */
  remove(task: string, id: string): boolean {
    const queue = this.queues.get(task) ?? [];
    const rest = queue.filter((m) => m.id !== id);
    if (rest.length === queue.length) return false;
    if (rest.length) this.queues.set(task, rest);
    else this.queues.delete(task);
    return true;
  }
  /** Takes every waiting message, oldest first. */
  take(task: string): QueuedMessage[] {
    const queue = this.queues.get(task) ?? [];
    this.queues.delete(task);
    return queue;
  }
  /** Whether an agent turn of the task is running and can be interrupted now. */
  interruptible(task: string): boolean {
    return this.interrupts.has(task);
  }
  /** Ends the running turn's current step, so the queued messages go next. False when none runs. */
  async interrupt(task: string): Promise<boolean> {
    const interrupt = this.interrupts.get(task);
    if (!interrupt) return false;
    await interrupt();
    return true;
  }
  /** The inbox one agent call of the task reads; `onTake` hears each batch it takes. */
  inbox(task: string, onTake: (messages: QueuedMessage[]) => void): TurnInbox {
    return {
      take: () => {
        const messages = this.take(task);
        if (messages.length) onTake(messages);
        return messages.map((m) => m.text);
      },
      attach: (interrupt) => {
        this.interrupts.set(task, interrupt);
        return () => {
          if (this.interrupts.get(task) === interrupt) this.interrupts.delete(task);
        };
      },
    };
  }
}
