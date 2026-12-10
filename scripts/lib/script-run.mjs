// Output and failure handling shared by the repository scripts.
// Quiet mode is for agents: a step's output goes to a log file, success prints at most one result
// line, and a failure prints the failed step, the end of its output and the log path. Every failure
// is also appended to <data root>/logs/script-failures.jsonl, which the SessionStart hook reports.
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const TAIL_LINES = 20;
const KEEP_LOGS = 50;

export const dataRootDir = (env = process.env) =>
  env.FACTORY_ROOT ?? join(homedir(), '.local', 'share', 'factory');
export const logsDir = (env = process.env) => join(dataRootDir(env), 'logs');
export const failuresFile = (env = process.env) => join(logsDir(env), 'script-failures.jsonl');

/**
 * Agents run commands without a terminal, so no TTY means quiet. CI keeps full output because its
 * log is the only record. `--verbose` or HARBOR_VERBOSE=1 always wins; HARBOR_QUIET=1 forces quiet.
 */
export function isQuiet({ env = process.env, argv = process.argv, tty = process.stdout.isTTY } = {}) {
  if (env.HARBOR_VERBOSE === '1' || argv.includes('--verbose')) return false;
  if (env.HARBOR_QUIET === '1') return true;
  if (env.CLAUDECODE === '1' || env.CLAUDE_CODE_SESSION_ID) return true;
  return !tty && !env.CI;
}

/** The last lines of a text without stack frames or blank lines, each cut to a readable width. */
export function tail(text, lines = TAIL_LINES) {
  return text
    .trimEnd()
    .split('\n')
    .filter((line) => line.trim() && !/^\s+at /.test(line))
    .slice(-lines)
    .map((line) => (line.length > 200 ? `${line.slice(0, 200)}…` : line))
    .join('\n');
}

function pruneLogs(dir) {
  try {
    const files = readdirSync(dir)
      .map((name) => ({ name, at: statSync(join(dir, name)).mtimeMs }))
      .sort((a, b) => b.at - a.at);
    for (const { name } of files.slice(KEEP_LOGS)) rmSync(join(dir, name), { force: true });
  } catch {
    // Pruning is housekeeping; a script never fails because of it.
  }
}

export class StepFailed extends Error {
  constructor(label, status, output) {
    super(`${label} failed (exit ${status ?? 'signal'})`);
    this.step = label;
    this.status = status;
    this.output = output;
  }
}

/** One script invocation: its quiet setting, its log file and its failure record. */
export function reporter(script, { env = process.env, quiet = isQuiet({ env }) } = {}) {
  const dir = join(logsDir(env), 'scripts');
  let logPath;
  const log = () => {
    if (!logPath) {
      mkdirSync(dir, { recursive: true });
      pruneLogs(dir);
      logPath = join(dir, `${script}-${new Date().toISOString().replaceAll(':', '-')}-${process.pid}.log`);
    }
    return logPath;
  };
  const write = (text) => {
    try {
      appendFileSync(log(), text.endsWith('\n') ? text : `${text}\n`);
    } catch {
      // An unwritable log must not turn a working step into a failure.
    }
  };

  return {
    quiet,
    get logPath() {
      return logPath;
    },
    /** Progress: printed to stderr when verbose, only logged when quiet; stdout carries only results. */
    info(message) {
      write(message);
      if (!quiet) console.error(message);
    },
    /** Something a person or agent must act on, even when the script succeeds. */
    warn(message) {
      write(message);
      console.error(message);
    },
    /** The script's result: always printed, kept to one or two lines. */
    result(message) {
      write(message);
      console.log(message);
    },
    /**
     * Runs a command. Verbose mode streams it; quiet mode sends it to the log. Throws StepFailed
     * when it fails, unless `allowFailure` is set, which returns the status instead.
     */
    run(label, command, args, { cwd, env: childEnv, allowFailure = false } = {}) {
      write(`==> ${label}`);
      if (!quiet) console.error(`==> ${label}`);
      let status;
      let output = '';
      if (quiet) {
        const fd = openSync(log(), 'a');
        try {
          status = spawnSync(command, args, { cwd, env: childEnv, stdio: ['ignore', fd, fd] }).status;
        } finally {
          closeSync(fd);
        }
        if (status !== 0) output = readFileSync(log(), 'utf8').split(`==> ${label}\n`).at(-1) ?? '';
      } else {
        const r = spawnSync(command, args, { cwd, env: childEnv, stdio: ['inherit', 2, 2] });
        status = r.error ? 127 : r.status;
      }
      if (status !== 0 && !allowFailure) throw new StepFailed(label, status, output);
      return status;
    },
    /** Prints a failure briefly, records it, and sets a failing exit code. */
    fail(error, { args = process.argv.slice(2) } = {}) {
      const message = String(error?.message ?? error);
      // A log that only holds this line adds nothing, so its path is shown only after real output.
      const hadOutput = Boolean(logPath);
      if (hadOutput) write(`FAILED: ${message}`);
      console.error(`${script}: ${message}`);
      if (quiet && error?.output) console.error(tail(error.output));
      if (hadOutput) console.error(`${script}: log ${logPath}`);
      try {
        mkdirSync(logsDir(env), { recursive: true });
        appendFileSync(
          failuresFile(env),
          JSON.stringify({
            at: new Date().toISOString(),
            script,
            args,
            step: error?.step,
            status: error?.status,
            message: message.slice(0, 500),
            log: hadOutput ? logPath : undefined,
            cwd: process.cwd(),
          }) + '\n',
        );
      } catch {
        // The failure is already on stderr; losing the record must not hide it.
      }
      process.exitCode = 1;
    },
  };
}

/** Runs a script body with a reporter and turns any thrown error into a recorded failure. */
export async function main(script, body, options) {
  const r = reporter(script, options);
  try {
    await body(r);
  } catch (error) {
    r.fail(error);
  }
  return r;
}
