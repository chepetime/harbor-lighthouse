#!/usr/bin/env node
// One-step local setup: install dependencies, put `harbor` on PATH, run `harbor doctor`.
// Usage: pnpm run setup [-- --no-install] [-- --no-doctor] [-- --no-hooks]
// FACTORY_BIN_DIR overrides the link directory (default ~/.local/bin).
import { spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, mkdirSync, readlinkSync, rmSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const target = join(root, 'bin', 'harbor');
const binDir = resolve(process.env.FACTORY_BIN_DIR ?? join(homedir(), '.local', 'bin'));
const link = join(binDir, 'harbor');

function fail(message) {
  console.error(`setup: ${message}`);
  process.exit(1);
}

function step(title) {
  console.log(`\n==> ${title}`);
}

const major = Number(process.versions.node.split('.')[0]);
if (major < 26)
  fail(
    `Node.js 26 or later is required; found ${process.version}. Install it (e.g. \`mise use -g node@26\`).`,
  );

if (!args.has('--no-install')) {
  step('Installing dependencies (pnpm install --frozen-lockfile)');
  const install = spawnSync('pnpm', ['install', '--frozen-lockfile'], { cwd: root, stdio: 'inherit' });
  if (install.error)
    fail('pnpm was not found. Install it with `brew install pnpm` or `npm install -g pnpm`.');
  if (install.status !== 0) fail('pnpm install failed; see the output above.');
}

if (!args.has('--no-hooks')) {
  // A relative hooksPath resolves per worktree, so the hooks always match the checkout. Safe to rerun.
  step('Installing git hooks (core.hooksPath scripts/git-hooks)');
  const current = spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: root, encoding: 'utf8' });
  const value = current.stdout?.trim();
  if (value && value !== 'scripts/git-hooks') console.log(`Replacing core.hooksPath ${value}`);
  const set = spawnSync('git', ['config', 'core.hooksPath', 'scripts/git-hooks'], { cwd: root });
  if (set.status !== 0) fail('git config core.hooksPath failed; is this a git checkout?');
  for (const hook of ['pre-commit', 'post-commit'])
    try {
      chmodSync(join(root, 'scripts', 'git-hooks', hook), 0o755);
    } catch {
      /* a missing launcher is reported by git on first use */
    }
  console.log(
    'Hooks: pre-commit (prettier + oxlint on staged files), post-commit (checks main in the background).',
  );
}

function linkStat(path) {
  try {
    return lstatSync(path);
  } catch {
    return undefined;
  }
}

step(`Linking ${link} -> ${target}`);
mkdirSync(binDir, { recursive: true });
const existing = linkStat(link);
if (existing && !existing.isSymbolicLink())
  fail(`${link} exists and is not a symbolic link; move it away and rerun.`);
if (existing && readlinkSync(link) !== target) console.log(`Replacing link to ${readlinkSync(link)}`);
if (existing) rmSync(link);
symlinkSync(target, link);
console.log('Linked.');

// The old `factory` name stays as an alias, but another checkout's link is left alone: replacing it
// would silently move every `factory` call on this machine to this checkout.
const alias = join(binDir, 'factory');
const aliasTarget = join(root, 'bin', 'factory');
const aliasStat = linkStat(alias);
const aliasPoints = aliasStat?.isSymbolicLink() ? readlinkSync(alias) : undefined;
if (!aliasStat || aliasPoints === aliasTarget) {
  if (aliasStat) rmSync(alias);
  symlinkSync(aliasTarget, alias);
  console.log(`Alias ${alias} -> ${aliasTarget} (the former name).`);
} else
  console.log(
    `Left ${alias} alone: it points to ${aliasPoints ?? 'a file that is not a link'}. Use \`harbor\` for this checkout.`,
  );

const onPath = (process.env.PATH ?? '').split(delimiter).some((dir) => dir && resolve(dir) === binDir);
if (!onPath) {
  console.log(`\n${binDir} is not on your PATH. Add this line to ~/.zshrc, then open a new terminal:`);
  console.log(`  export PATH="${binDir}:$PATH"`);
}

if (!args.has('--no-doctor')) {
  step('Checking prerequisites (harbor doctor)');
  const doctor = spawnSync(process.execPath, [target, 'doctor'], { cwd: root, stdio: 'inherit' });
  if (doctor.status !== 0)
    fail('some checks failed; follow the fixes above, then run `harbor doctor` again.');
}

console.log(`\nDone. Run \`harbor --help\`${onPath ? '' : ' (after updating PATH)'} to get started.`);
