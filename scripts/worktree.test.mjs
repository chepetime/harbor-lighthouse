import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./worktree.mjs', import.meta.url));
test('isolated launch refuses an occupied health port before starting services', async () => {
  const servers = [];
  try {
    for (let i = 0; i < 3; i++) {
      const server = createServer();
      await new Promise((done) => server.listen(0, done));
      servers.push(server);
    }
    const ports = servers.map((server) => server.address().port);
    await Promise.all(servers.slice(0, 2).map((server) => new Promise((done) => server.close(done))));
    const data = mkdtempSync(join(tmpdir(), 'factory-worktree-data-'));
    const result = spawnSync(process.execPath, [script, 'run', ...ports.map(String)], {
      encoding: 'utf8',
      env: { ...process.env, FACTORY_ROOT: data },
    });
    assert.equal(existsSync(join(data, 'logs', 'script-failures.jsonl')), false);
    rmSync(data, { recursive: true, force: true });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /EADDRINUSE/);
  } finally {
    for (const server of servers) if (server.listening) await new Promise((done) => server.close(done));
  }
});
test('worktrees isolate dirty source, clean rebuildable files, and settle the branch on removal', () => {
  const parent = mkdtempSync(join(tmpdir(), 'factory-worktree-'));
  const main = join(parent, 'repo');
  const git = (...args) =>
    execFileSync('git', args, { cwd: main, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  execFileSync('git', ['init', '-q', '-b', 'main', main]);
  // HARBOR_QUIET: the result line is the whole stdout, as an agent sees it.
  const env = { ...process.env, HARBOR_QUIET: '1', FACTORY_ROOT: join(parent, 'data') };
  const run = (...args) =>
    spawnSync(process.execPath, [script, ...args], { cwd: main, encoding: 'utf8', env });
  const hasBranch = (name) =>
    spawnSync('git', ['show-ref', '--verify', '--quiet', `refs/heads/${name}`], { cwd: main }).status === 0;
  try {
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    writeFileSync(join(main, 'source'), 'committed');
    writeFileSync(join(main, '.gitignore'), '.env\nnode_modules/\n.next/\n');
    git('add', '.');
    git('commit', '-m', 'initial');
    writeFileSync(join(main, 'source'), 'dirty');
    writeFileSync(join(main, '.env'), 'SECRET=source');

    const created = run('new', 'feature/test');
    assert.equal(created.status, 0, created.stderr);
    const target = created.stdout.trim();
    assert.ok(target.endsWith('--feature-test'), target);
    assert.equal(readFileSync(join(target, 'source'), 'utf8'), 'committed');
    assert.equal(existsSync(join(target, '.env')), false);
    // Rerunning returns the same checkout instead of failing.
    const again = run('new', 'feature/test');
    assert.equal(again.status, 0, again.stderr);
    assert.equal(again.stdout.trim(), target);

    // A secret stops removal and is named; dependencies and build output do not.
    writeFileSync(join(target, '.env'), 'SECRET=target');
    mkdirSync(join(target, 'node_modules', 'x'), { recursive: true });
    mkdirSync(join(target, '.next'), { recursive: true });
    const refused = run('remove', 'feature/test');
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /!! \.env/);
    assert.doesNotMatch(refused.stderr, /node_modules/);
    assert.equal(existsSync(target), true);
    rmSync(join(target, '.env'));

    // No commits beyond main: the branch goes with the checkout.
    const removed = run('remove', 'feature/test');
    assert.equal(removed.status, 0, removed.stderr);
    assert.match(removed.stdout, /deleted branch feature\/test/);
    assert.equal(existsSync(target), false);
    assert.equal(hasBranch('feature/test'), false);
    assert.equal(readFileSync(join(main, 'source'), 'utf8'), 'dirty');

    // A branch with its own commit is kept; once main has the change (cherry-picked), it is deleted.
    const work = run('new', 'work').stdout.trim();
    writeFileSync(join(work, 'feature'), 'x');
    execFileSync('git', ['-C', work, 'add', 'feature']);
    execFileSync('git', ['-C', work, 'commit', '-q', '-m', 'feature']);
    const kept = run('remove', 'work');
    assert.equal(kept.status, 0, kept.stderr);
    assert.match(kept.stdout, /kept branch work: 1 commit/);
    // The branch survives without a checkout; new attaches it again.
    const reattached = run('new', 'work');
    assert.equal(reattached.status, 0, reattached.stderr);
    assert.equal(existsSync(join(reattached.stdout.trim(), 'feature')), true);
    git('stash');
    git('cherry-pick', 'work');
    git('stash', 'pop');
    assert.match(run('remove', 'work').stdout, /deleted branch work \(its changes are on main\)/);

    // Removing what is already gone succeeds.
    assert.equal(run('remove', 'work').status, 0);
    assert.equal(run('run', '3000', '3000').status, 1);
    assert.equal(run('run', '3000', '65535').status, 1);
    assert.equal(run('run', '4321', '4320').status, 1);
    assert.equal(run('run', '3000', '4320', '3000').status, 1);
    assert.equal(run('new', '--force').status, 1);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});
