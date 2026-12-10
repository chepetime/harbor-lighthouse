// Server-only: a task's session log (agent messages, tool calls and results) from the backend.
import 'server-only';
import { z } from 'zod';
import { backendCall } from '@factory/backend-client';
import { backendError, type Result } from '@/lib/factory';

const Entry = z.discriminatedUnion('kind', [
  z.object({ at: z.string(), kind: z.literal('run'), text: z.string() }),
  z.object({ at: z.string(), kind: z.literal('user'), text: z.string() }),
  z.object({
    at: z.string(),
    kind: z.literal('text'),
    text: z.string(),
    step: z.string().optional(),
    sub: z.boolean().optional(),
  }),
  z.object({
    at: z.string(),
    kind: z.literal('tool'),
    tool: z.string(),
    input: z.string(),
    call: z.string().optional(),
    step: z.string().optional(),
    sub: z.boolean().optional(),
  }),
  z.object({
    at: z.string(),
    kind: z.literal('result'),
    ok: z.boolean(),
    text: z.string(),
    call: z.string().optional(),
    sub: z.boolean().optional(),
  }),
]);
export type SessionEntry = z.infer<typeof Entry>;
const RunProcess = z.object({
  pid: z.number(),
  elapsed_s: z.number(),
  command: z.string(),
  depth: z.number(),
});
export type RunProcess = z.infer<typeof RunProcess>;
const QueuedMessage = z.object({ id: z.string(), text: z.string(), at: z.string() });
export type QueuedMessage = z.infer<typeof QueuedMessage>;
const Session = z.object({
  entries: z.array(Entry),
  live: z.boolean(),
  /** Messages the person sent that the agent has not received yet. */
  queued: z.array(QueuedMessage).default([]),
  /** Whether an agent turn runs now, so "Send now" interrupts it rather than stopping the run. */
  interruptible: z.boolean().default(false),
  /** While live: the commands running in the run's worktree. */
  processes: z.array(RunProcess).optional(),
});
export type RunSession = z.infer<typeof Session>;

export async function readRunSession(project: string, id: string): Promise<Result<RunSession>> {
  try {
    return {
      ok: true,
      value: Session.parse(JSON.parse((await backendCall('GetRunSession', { project, id })).json)),
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof z.ZodError ? 'The backend returned an invalid session.' : backendError(error),
    };
  }
}

const SendReply = z.object({
  queued: z.array(QueuedMessage),
  delivery: z.enum(['queued', 'interrupted', 'stopped', 'replied']),
});
export type SendReply = z.infer<typeof SendReply>;

/** Queues a message for the task's working agent; `now` ends its current step first. */
export async function sendRunMessageRun(
  project: string,
  id: string,
  text: string,
  now: boolean,
): Promise<Result<SendReply>> {
  try {
    const reply = await backendCall('SendRunMessage', { project, json: JSON.stringify({ id, text, now }) });
    return { ok: true, value: SendReply.parse(JSON.parse(reply.json)) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof z.ZodError ? 'The backend returned an invalid reply.' : backendError(error),
    };
  }
}

export async function removeRunMessageRun(
  project: string,
  id: string,
  message: string,
): Promise<Result<QueuedMessage[]>> {
  try {
    const reply = await backendCall('RemoveRunMessage', { project, json: JSON.stringify({ id, message }) });
    return {
      ok: true,
      value: z.object({ queued: z.array(QueuedMessage) }).parse(JSON.parse(reply.json)).queued,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof z.ZodError ? 'The backend returned an invalid reply.' : backendError(error),
    };
  }
}
