// The processes an agent's commands started in its worktree, for the Run panel's "Now running"
// view. The SDK reports a command's output only when it ends, so these are the only sign of
// progress while a long command (tests, a build) runs. Found by working directory, since the agent's
// own process id is not exposed: every command it runs starts inside the worktree.
import { run, type ProcessResult } from '@factory/adapters-process';

export interface RunProcess {
  pid: number;
  /** Seconds since the process started. */
  elapsed_s: number;
  command: string;
  /** Nesting under the other listed processes: 0 for a command the agent started. */
  depth: number;
}

type Exec = (command: string, args: readonly string[]) => Promise<ProcessResult>;

const MAX = 8;
const COMMAND_CHARS = 200;
/** The agent's own Claude Code process: it sits in the worktree too, but it is not a command. */
const AGENT = /claude-agent-sdk|\/claude\s.*--output-format/;
/** Wrappers that only start the real command: the agent's shell, and pnpm's signal and log relays. */
const WRAPPER = /^(\S*\/)?(zsh|bash|sh) -c (source |trap )/;

/** Process ids whose working directory is `dir` or below, from `lsof -d cwd -Fpn`. */
export function pidsIn(lsof: string, dir: string): number[] {
  const root = dir.replace(/\/+$/, '');
  const pids: number[] = [];
  let pid = 0;
  for (const line of lsof.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (line.startsWith('n') && pid) {
      const path = line.slice(1);
      if (path === root || path.startsWith(`${root}/`)) pids.push(pid);
    }
  }
  return [...new Set(pids)];
}

/** `ps` elapsed time, `[[dd-]hh:]mm:ss`, in seconds. */
export function elapsedSeconds(etime: string): number {
  const [days, clock] = etime.includes('-') ? etime.split('-') : ['0', etime];
  const parts = clock!.split(':').map(Number);
  while (parts.length < 3) parts.unshift(0);
  const [h, m, s] = parts as [number, number, number];
  return Number(days) * 86_400 + h * 3600 + m * 60 + s;
}

/**
 * The commands worth showing from `ps -o pid=,ppid=,etime=,command=` lines: without the agent and
 * the wrappers, without a relay that repeats its parent's arguments, oldest first, each indented
 * under the nearest listed ancestor.
 */
export function tidyProcesses(ps: string): RunProcess[] {
  const rows = ps
    .split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map(([, pid, ppid, etime, command]) => ({
      pid: Number(pid),
      ppid: Number(ppid),
      elapsed_s: elapsedSeconds(etime!),
      command: command!.replace(/\\012/g, ' ').replace(/\s+/g, ' ').trim(),
    }));
  const byPid = new Map(rows.map((r) => [r.pid, r]));
  const args = (command: string) => command.replace(/^\S+/, (bin) => bin.split('/').pop()!);
  const shown = (r: (typeof rows)[number]) => {
    if (AGENT.test(r.command) || WRAPPER.test(r.command)) return false;
    const parent = byPid.get(r.ppid);
    return !parent || args(parent.command) !== args(r.command);
  };
  const kept = new Set(rows.filter(shown).map((r) => r.pid));
  const depth = (r: (typeof rows)[number]): number => {
    let d = 0;
    for (let p = byPid.get(r.ppid); p; p = byPid.get(p.ppid)) if (kept.has(p.pid)) d++;
    return d;
  };
  return rows
    .filter((r) => kept.has(r.pid))
    .sort((a, b) => b.elapsed_s - a.elapsed_s || a.pid - b.pid)
    .slice(0, MAX)
    .map((r) => ({
      pid: r.pid,
      elapsed_s: r.elapsed_s,
      command: r.command.length > COMMAND_CHARS ? `${r.command.slice(0, COMMAND_CHARS - 1)}…` : r.command,
      depth: depth(r),
    }));
}

const cache = new Map<string, { at: number; value: Promise<RunProcess[]> }>();

/**
 * The commands running in `dir` now. Several viewers poll the same run, so one answer serves them
 * for a second. A machine without lsof or ps shows none rather than failing the session.
 */
export function processesIn(
  dir: string,
  exec: Exec = (command, args) => run(command, args, { timeoutMs: 3000, captureLimit: 2_000_000 }),
): Promise<RunProcess[]> {
  const hit = cache.get(dir);
  if (hit && Date.now() - hit.at < 1000) return hit.value;
  const value = (async () => {
    const lsof = await exec('lsof', ['-nP', '-w', '-d', 'cwd', '-Fpn']);
    const pids = pidsIn(lsof.stdout, dir);
    if (!pids.length) return [];
    const ps = await exec('ps', ['-o', 'pid=,ppid=,etime=,command=', '-p', pids.join(',')]);
    return tidyProcesses(ps.stdout);
  })().catch(() => []);
  cache.set(dir, { at: Date.now(), value });
  for (const [key, entry] of cache) if (Date.now() - entry.at > 10_000) cache.delete(key);
  return value;
}
