#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { parseEnv } from 'node:util';
import { DATA_ENV, mismatchedKeys } from './data-env.mjs';
import { dataRootDir, main } from './lib/script-run.mjs';
import { seedNodeModules } from './seed-node-modules.mjs';

const help = `Usage: node scripts/worktree.mjs <command> [--verbose]
  new <branch> [base=HEAD] [--install]  Create an isolated sibling checkout (reuses an existing one)
  list                               List Git worktrees
  remove <branch>                     Remove a linked checkout; delete the branch once main has it
  run <web-port> <backend-port> [health-port=backend+1]  Start isolated fullstack
Dependencies use pnpm's shared store; --install clones node_modules copy-on-write from the
main checkout when the lockfile matches (scripts/seed-node-modules.mjs). Secrets are never copied.
Removal deletes only files that can be rebuilt (dependencies, build output, a data env file that
matches storage.json); anything else ignored, untracked or modified stops it.
`;
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
const branchExists = (branch) =>
  spawnSync('git', ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`]).status === 0;

class UsageError extends Error {}

/** Each checkout as { path, branch }; the first is the primary checkout. */
export function worktrees() {
  return git('worktree', 'list', '--porcelain', '-z')
    .split('\0\0')
    .filter(Boolean)
    .map((record) => {
      const fields = record.split('\0');
      const ref = fields.find((field) => field.startsWith('branch '));
      return { path: fields[0].slice('worktree '.length), branch: ref?.slice('branch refs/heads/'.length) };
    });
}

const REBUILDABLE = [/(^|\/)node_modules\/$/, /(^|\/)\.next\/$/, /\.tsbuildinfo$/, /(^|\/)next-env\.d\.ts$/];

/** An ignored path removal may delete: dependencies, build output, or a data env storage.json still holds. */
export function rebuildable(path, target, env = process.env) {
  if (REBUILDABLE.some((pattern) => pattern.test(path))) return true;
  if (path !== DATA_ENV) return false;
  try {
    const storage = JSON.parse(readFileSync(join(dataRootDir(env), 'storage.json'), 'utf8'));
    const fileEnv = parseEnv(readFileSync(join(target, DATA_ENV), 'utf8'));
    return storage.kind === 'postgres-s3' && mismatchedKeys(fileEnv, storage).length === 0;
  } catch {
    return false;
  }
}

/** Splits `git status --porcelain --ignored -z` into paths to delete and paths that stop removal. */
export function classify(status, target, env) {
  const clean = [];
  const blocking = [];
  for (const entry of status.split('\0').filter(Boolean)) {
    const code = entry.slice(0, 2);
    const path = entry.slice(3);
    if (code === '!!' && rebuildable(path, target, env)) clean.push(path);
    else blocking.push(`${code.trim()} ${path}`);
  }
  return { clean, blocking };
}

/** Commits on `branch` whose change is not on `primary`; a cherry-picked commit counts as present. */
function unmerged(branch, primary) {
  return git('cherry', primary, branch)
    .split('\n')
    .filter((line) => line.startsWith('+')).length;
}

function destinationFor(branch) {
  const main = dirname(resolve(git('rev-parse', '--git-common-dir')));
  // `/` becomes `-`: an encoded slash (%2F) in a path breaks Node's ESM loader and Vitest.
  // feature/a and feature-a then share a path; the existence check refuses the second.
  const name = `${basename(main)}--${encodeURIComponent(branch.replaceAll('/', '-'))}`;
  return { main, destination: resolve(dirname(main), name) };
}

function create(r, args) {
  const install = args.includes('--install');
  const positional = args.filter((arg) => arg !== '--install' && arg !== '--verbose');
  const [branch, base = 'HEAD'] = positional;
  if (!branch || positional.length > 2 || positional.some((arg) => arg.startsWith('-')))
    throw new UsageError(help);
  git('check-ref-format', '--branch', branch);
  git('worktree', 'prune');
  const { main, destination } = destinationFor(branch);
  const existing = worktrees().find((tree) => tree.branch === branch);
  if (existing) r.info(`Reusing the checkout of ${branch}.`);
  else if (existsSync(destination))
    throw new Error(`Destination exists and is not a checkout of ${branch}: ${destination}`);
  else if (branchExists(branch)) git('worktree', 'add', destination, branch);
  else {
    git('rev-parse', '--verify', `${base}^{commit}`);
    git('worktree', 'add', '-b', branch, destination, base);
  }
  const path = existing?.path ?? destination;
  if (install && !existsSync(join(path, 'node_modules'))) seedNodeModules(path, main, r);
  r.result(path);
}

/** Deletes rebuildable files, then the checkout; throws, listing them, when other files remain. */
function removeCheckout(path) {
  const status = execFileSync('git', ['-C', path, 'status', '--porcelain', '--ignored', '-z'], {
    encoding: 'utf8',
  });
  const { clean, blocking } = classify(status, path);
  if (blocking.length)
    throw new Error(
      `${path} has files that cannot be rebuilt; commit, move or delete them, then rerun:\n  ` +
        blocking.slice(0, 8).join('\n  ') +
        (blocking.length > 8 ? `\n  … and ${blocking.length - 8} more` : ''),
    );
  for (const file of clean) rmSync(join(path, file), { recursive: true, force: true });
  git('worktree', 'remove', path);
}

function settleBranch(branch, primary) {
  if (!branchExists(branch)) return `no branch ${branch}`;
  if (!primary || branch === primary) return `kept branch ${branch}`;
  const ahead = unmerged(branch, primary);
  if (ahead > 0) return `kept branch ${branch}: ${ahead} commit(s) not on ${primary}`;
  git('branch', '-D', branch);
  return `deleted branch ${branch} (its changes are on ${primary})`;
}

function remove(r, args) {
  const branch = args.find((arg) => !arg.startsWith('--'));
  if (!branch) throw new UsageError(help);
  git('check-ref-format', '--branch', branch);
  git('worktree', 'prune');
  const [primary, ...linked] = worktrees();
  const tree = linked.find((t) => t.branch === branch);
  if (primary.branch === branch || tree?.path === git('rev-parse', '--show-toplevel'))
    throw new Error('Refusing to remove the current or primary checkout');
  const notes = [];
  if (tree) {
    removeCheckout(tree.path);
    notes.push(`removed ${tree.path}`);
  }
  notes.push(settleBranch(branch, primary.branch));
  r.result(`worktree: ${notes.join('; ')}.`);
}

async function runStack(args) {
  const ports = args.map(Number);
  if (ports.length === 2) ports.push(ports[1] + 1);
  if (
    ports.some((port) => !Number.isInteger(port) || port < 1024 || port > 65535) ||
    new Set(ports).size !== 3
  )
    throw new UsageError('Web, backend, and health ports must be distinct and between 1024 and 65535');
  for (const port of ports) {
    const free = await new Promise((done) => {
      const server = createServer();
      server.once('error', () => done(false));
      server.listen(port, () => server.close(() => done(true)));
    });
    if (!free) throw new UsageError(`Port ${port} is in use (EADDRINUSE); pick another.`);
  }
  const root = git('rev-parse', '--show-toplevel');
  const result = spawnSync('pnpm', ['web', '--', '--dev'], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      PORT: String(ports[0]),
      FACTORY_BACKEND_PORT: String(ports[1]),
      FACTORY_HEALTH_PORT: String(ports[2]),
      FACTORY_BACKEND_ADDRESS: `127.0.0.1:${ports[1]}`,
      FACTORY_ROOT: resolve(root, '.turri', 'worktree-data'),
      FACTORY_REQUIRE_OWN_BACKEND: '1',
    },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

async function dispatch(r, command, args) {
  if (command === 'list' && args.length === 0) r.result(git('worktree', 'list'));
  else if (command === 'new') create(r, args);
  else if (command === 'remove') remove(r, args);
  else if (command === 'run' && (args.length === 2 || args.length === 3)) await runStack(args);
  else throw new UsageError(help);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help') console.log(help);
  else
    await main(`worktree-${command}`, async (r) => {
      try {
        await dispatch(r, command, args);
      } catch (error) {
        // A usage mistake is the caller's to fix, not a script failure to record.
        if (!(error instanceof UsageError)) throw error;
        console.error(error.message);
        process.exitCode = 1;
      }
    });
}
