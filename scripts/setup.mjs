#!/usr/bin/env node
// One-step local setup: install dependencies, put `harbor` on PATH, run `harbor doctor`.
// Usage: pnpm run setup [-- --no-install] [-- --no-doctor] [-- --no-hooks] [-- --verbose]
// FACTORY_BIN_DIR overrides the link directory (default ~/.local/bin).
// Safe to rerun: every step checks what is there before it changes anything.
import { spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, mkdirSync, readlinkSync, rmSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from './lib/script-run.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const target = join(root, 'bin', 'harbor');
const binDir = resolve(process.env.FACTORY_BIN_DIR ?? join(homedir(), '.local', 'bin'));
const link = join(binDir, 'harbor');

function linkStat(path) {
  try {
    return lstatSync(path);
  } catch {
    return undefined;
  }
}

function installDependencies(r) {
  if (spawnSync('pnpm', ['--version'], { stdio: 'ignore' }).error)
    throw new Error('pnpm was not found. Install it with `npm install -g pnpm@12.18.0`.');
  r.run('pnpm install --frozen-lockfile', 'pnpm', ['install', '--frozen-lockfile'], { cwd: root });
}

function installHooks(r) {
  // A relative hooksPath resolves per worktree, so the hooks always match the checkout.
  const current = spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: root, encoding: 'utf8' });
  const value = current.stdout?.trim();
  if (value && value !== 'scripts/git-hooks') r.info(`Replacing core.hooksPath ${value}`);
  r.run(
    'git config core.hooksPath scripts/git-hooks',
    'git',
    ['config', 'core.hooksPath', 'scripts/git-hooks'],
    {
      cwd: root,
    },
  );
  for (const hook of ['pre-commit', 'post-commit'])
    try {
      chmodSync(join(root, 'scripts', 'git-hooks', hook), 0o755);
    } catch {
      // git reports a missing hook launcher on first use.
    }
}

function linkCommands(r) {
  mkdirSync(binDir, { recursive: true });
  const existing = linkStat(link);
  if (existing && !existing.isSymbolicLink())
    throw new Error(`${link} exists and is not a symbolic link; move it away and rerun.`);
  if (existing && readlinkSync(link) !== target) r.info(`Replacing link to ${readlinkSync(link)}`);
  if (existing) rmSync(link);
  symlinkSync(target, link);

  // The old `factory` name stays as an alias, but another checkout's link is left alone: replacing it
  // would silently move every `factory` call on this machine to this checkout.
  const alias = join(binDir, 'factory');
  const aliasTarget = join(root, 'bin', 'factory');
  const aliasStat = linkStat(alias);
  const aliasPoints = aliasStat?.isSymbolicLink() ? readlinkSync(alias) : undefined;
  if (!aliasStat || aliasPoints === aliasTarget) {
    if (aliasStat) rmSync(alias);
    symlinkSync(aliasTarget, alias);
  } else
    r.result(
      `Left ${alias} alone: it points to ${aliasPoints ?? 'a file that is not a link'}. Use \`harbor\` for this checkout.`,
    );
}

await main('setup', (r) => {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 26)
    throw new Error(
      `Node.js 26 or later is required; found ${process.version}. Install it (e.g. \`mise use -g node@26\`).`,
    );
  if (!args.has('--no-install')) installDependencies(r);
  if (!args.has('--no-hooks')) installHooks(r);
  linkCommands(r);
  const onPath = (process.env.PATH ?? '').split(delimiter).some((dir) => dir && resolve(dir) === binDir);
  if (!onPath)
    r.result(
      `${binDir} is not on your PATH. Add to ~/.zshrc, then open a new terminal:\n  export PATH="${binDir}:$PATH"`,
    );
  if (!args.has('--no-doctor')) {
    try {
      r.run('harbor doctor', process.execPath, [target, 'doctor'], { cwd: root });
    } catch (error) {
      error.message = 'harbor doctor found failing checks; fix them, then run `harbor doctor` again';
      throw error;
    }
  }
  r.result(`setup: ready. Run \`harbor --help\`${onPath ? '' : ' after updating PATH'}.`);
});
