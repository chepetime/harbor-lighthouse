'use client';
// The bottom line of a live run: what the agent is doing right now and for how long. The SDK sends
// a command's output only when it ends, so for a long command (tests, a build) this shows its
// elapsed time and the processes it started in the worktree, the only sign it is still moving.
import { LoaderCircle, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';

export type NowEntry =
  | { at: string; kind: 'run' | 'text' | 'user'; text: string }
  | { at: string; kind: 'tool'; tool: string; input: string; call?: string }
  | { at: string; kind: 'result'; ok: boolean; text: string; call?: string };

export type NowProcess = { pid: number; elapsed_s: number; command: string; depth: number };

/** A command still running with no process left in the worktree may be waiting on input or stuck. */
const SILENT_WARN_S = 600;
/** `| tail`, `| head` and `| grep` hold the output until the command ends. */
const HELD = /\|\s*(tail|head|grep)\b/;

export function elapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * The newest tool call without a result since the agent last wrote: the step it waits on. Calls
 * before its latest message ended or were dropped, so they are never shown as running.
 */
export function openCall(entries: readonly NowEntry[]): Extract<NowEntry, { kind: 'tool' }> | undefined {
  const done = new Set(entries.flatMap((e) => (e.kind === 'result' && e.call ? [e.call] : [])));
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i]!;
    if (e.kind === 'text' || e.kind === 'run' || e.kind === 'user') return undefined;
    if (e.kind === 'tool' && e.call && !done.has(e.call)) return e;
  }
  return undefined;
}

export function NowRunning({
  entries,
  processes = [],
  author,
  polledAt,
}: {
  entries: readonly NowEntry[];
  processes?: readonly NowProcess[];
  author: string;
  /** When `processes` was read, so their times keep counting between polls. */
  polledAt: number;
}) {
  const now = useNow();
  const call = openCall(entries);
  const since = (iso: string | undefined) => (iso ? (now - Date.parse(iso)) / 1000 : 0);
  const running = call ? since(call.at) : 0;
  const bash = call?.tool === 'Bash';
  const stuck = bash && running > SILENT_WARN_S && processes.length === 0;
  return (
    <div
      role="status"
      aria-live="off"
      className="sticky bottom-0 z-10 -mx-1 flex flex-col gap-1.5 rounded-lg border bg-background/95 px-3 py-2 text-xs shadow-xs backdrop-blur"
    >
      <div className="flex min-w-0 items-center gap-2">
        <LoaderCircle
          className="size-3.5 shrink-0 text-muted-foreground motion-safe:animate-spin"
          aria-hidden
        />
        {call ? (
          <>
            <span className="shrink-0 font-medium">Running {call.tool}</span>
            <code className="min-w-0 flex-1 truncate font-mono text-muted-foreground" title={call.input}>
              {call.input}
            </code>
          </>
        ) : (
          <span className="flex-1 font-medium">{author} is thinking</span>
        )}
        <span className="shrink-0 tabular-nums text-muted-foreground" title="Elapsed">
          {elapsed(call ? running : since(entries.at(-1)?.at))}
        </span>
      </div>
      {processes.length > 0 && (
        <ul aria-label="Processes in the worktree" className="flex flex-col gap-0.5 pl-5.5">
          {processes.map((p) => (
            <li
              key={p.pid}
              className="flex min-w-0 items-center gap-2"
              style={{ paddingLeft: `${p.depth * 12}px` }}
            >
              <code className="min-w-0 flex-1 truncate font-mono text-muted-foreground" title={p.command}>
                {p.command}
              </code>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {elapsed(p.elapsed_s + (now - polledAt) / 1000)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {bash && call && HELD.test(call.input) && (
        <p className="pl-5.5 text-muted-foreground">
          Its output goes through {HELD.exec(call.input)![1]}, so it shows when the command ends.
        </p>
      )}
      {stuck && (
        <p className="flex items-center gap-1.5 pl-5.5 text-amber-700 dark:text-amber-400">
          <TriangleAlert className="size-3.5" aria-hidden /> No process is running in the worktree. The
          command may be waiting for input or stuck; you can stop the run.
        </p>
      )}
    </div>
  );
}
