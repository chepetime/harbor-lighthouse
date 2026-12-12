// What the person types to a task while its run works: queued for the agent, sent now by ending the
// agent's current step, or, when the run ended meanwhile, sent as a reply. BackendService's message
// methods call these.
import { z } from 'zod';
import { ProjectName, TaskId } from '@factory/core';
import { Conflict } from './conflict.ts';
import { MESSAGE_LIMIT, type QueuedMessage } from './run-messages.ts';
import type { BackendService } from './service.ts';

const Send = z.object({
  project: ProjectName,
  id: TaskId,
  text: z.string().trim().min(1).max(MESSAGE_LIMIT),
  /** End the agent's current step so the message goes now, not when the step ends. */
  now: z.boolean().default(false),
});

export interface SendResult {
  queued: QueuedMessage[];
  /** How the message went: waiting for the agent, sent by interrupting it, or as a new reply. */
  delivery: 'queued' | 'interrupted' | 'stopped' | 'replied';
}

/**
 * Queues a message for the task's working agent. With `now` it ends the agent's current step so
 * the message is its next turn; when no agent turn can be interrupted (the run is in a check, or
 * the provider takes no input mid-call) the run stops and the message starts a reply.
 */
export async function sendRunMessage(s: BackendService, raw: unknown): Promise<SendResult> {
  const { project, id, text, now } = Send.parse(raw);
  if (!s.dispatcher.accepting) throw new Conflict('Backend is shutting down');
  await s.tasks.read(project, id);
  const key = `${project}/${id}`;
  if (!s.isScheduled(project, id)) {
    // The run ended while the person typed: the message is a reply.
    await s.start({ project, id, action: 'revise', note: text });
    return { queued: [], delivery: 'replied' };
  }
  s.executor.messages.enqueue(key, text);
  let delivery: SendResult['delivery'] = 'queued';
  if (now) {
    if (await s.executor.messages.interrupt(key)) delivery = 'interrupted';
    else {
      // The run's end hands the waiting messages to `deliverLeftover` as a reply.
      await s.stopRun({ project, id });
      delivery = 'stopped';
    }
  }
  return { queued: s.executor.messages.queued(key), delivery };
}

export function removeRunMessage(s: BackendService, raw: unknown): { queued: QueuedMessage[] } {
  const { project, id, message } = z
    .object({ project: ProjectName, id: TaskId, message: z.string().uuid() })
    .parse(raw);
  const key = `${project}/${id}`;
  if (!s.executor.messages.remove(key, message))
    throw new Conflict('The agent already received that message');
  return { queued: s.executor.messages.queued(key) };
}

/**
 * A run ended with messages its agent never took (it was stopped, or ended between turns): once the
 * dispatcher lets the run go, they start a reply. A task that takes no reply keeps them queued, and
 * its next agent turn reads them.
 */
export async function deliverLeftover(
  s: BackendService,
  project: string,
  id: string,
  runId: string,
): Promise<void> {
  await s.dispatcher.completion(runId)?.catch(() => undefined);
  const key = `${project}/${id}`;
  const messages = s.executor.messages.take(key);
  if (!messages.length) return;
  try {
    await s.start({ project, id, action: 'revise', note: messages.map((m) => m.text).join('\n\n') });
  } catch (error) {
    for (const m of messages) s.executor.messages.enqueue(key, m.text, m.at);
    process.stderr.write(
      `messages for ${key} stay queued: ${error instanceof Error ? error.message : String(error)}\n`,
    );
  }
}
