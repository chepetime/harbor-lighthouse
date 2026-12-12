// The queue of messages waiting for a task's agent, shared between the Run panel, which polls the
// session, and the composer, which sends and takes back messages. A window event, so the two need
// no common parent.
import type { QueuedMessage } from '@/lib/run-session';
export type { QueuedMessage };

export interface RunQueue {
  project: string;
  id: string;
  queued: QueuedMessage[];
  /** An agent turn runs now: "Send now" interrupts it instead of stopping the run. */
  interruptible: boolean;
}

const EVENT = 'factory:run-queue';
/** The newest queue per task, for a listener that mounts after the last poll. */
const last = new Map<string, RunQueue>();

export function publishRunQueue(queue: RunQueue): void {
  last.set(`${queue.project}/${queue.id}`, queue);
  window.dispatchEvent(new CustomEvent<RunQueue>(EVENT, { detail: queue }));
}

/** Calls `listener` with the task's newest queue now and each one published later; returns the unsubscribe. */
export function onRunQueue(project: string, id: string, listener: (queue: RunQueue) => void): () => void {
  const known = last.get(`${project}/${id}`);
  if (known) listener(known);
  const handle = (event: Event) => {
    const queue = (event as CustomEvent<RunQueue>).detail;
    if (queue.project === project && queue.id === id) listener(queue);
  };
  window.addEventListener(EVENT, handle);
  return () => window.removeEventListener(EVENT, handle);
}
