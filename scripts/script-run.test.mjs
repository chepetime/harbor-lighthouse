import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isQuiet, tail } from './lib/script-run.mjs';

const lib = new URL('./lib/script-run.mjs', import.meta.url).href;

test('quiet for agents and pipes, verbose for terminals, CI and explicit overrides', () => {
  assert.equal(isQuiet({ env: {}, argv: [], tty: true }), false);
  assert.equal(isQuiet({ env: {}, argv: [], tty: false }), true);
  assert.equal(isQuiet({ env: { CI: 'true' }, argv: [], tty: false }), false);
  assert.equal(isQuiet({ env: { CLAUDECODE: '1' }, argv: [], tty: true }), true);
  assert.equal(isQuiet({ env: { HARBOR_QUIET: '1' }, argv: [], tty: true }), true);
  assert.equal(isQuiet({ env: { CLAUDECODE: '1', HARBOR_VERBOSE: '1' }, argv: [], tty: false }), false);
  assert.equal(isQuiet({ env: { CLAUDECODE: '1' }, argv: ['--verbose'], tty: false }), false);
});

test('tail keeps the last lines and cuts long ones', () => {
  const text = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
  assert.deepEqual(tail(text, 2).split('\n'), ['line 28', 'line 29']);
  assert.equal(tail('x'.repeat(300)).length, 201);
});

/** Runs a script body through main() in a child process, as an agent would (no TTY, quiet). */
function runScript(body, env = {}) {
  const root = mkdtempSync(join(tmpdir(), 'script-run-'));
  const file = join(root, 'script.mjs');
  writeFileSync(file, `import { main } from '${lib}';\nawait main('demo', async (r) => {\n${body}\n});\n`);
  const result = spawnSync(process.execPath, [file], {
    encoding: 'utf8',
    env: { ...process.env, FACTORY_ROOT: root, HARBOR_QUIET: '1', HARBOR_VERBOSE: '', ...env },
  });
  return { ...result, root };
}

test('quiet success prints only the result line and keeps step output in the log', () => {
  const r = runScript(`
    r.info('progress');
    r.run('noisy', process.execPath, ['-e', 'for (let i = 0; i < 100; i++) console.log("noise " + i)']);
    r.result('done');`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'done\n');
  assert.equal(r.stderr, '');
  const [log] = readdirSync(join(r.root, 'logs', 'scripts'));
  assert.match(readFileSync(join(r.root, 'logs', 'scripts', log), 'utf8'), /noise 99/);
});

test('verbose progress and step output go to stderr so stdout stays the result', () => {
  const r = runScript(
    `
    r.info('progress');
    r.run('noisy', process.execPath, ['-e', 'console.log("noise")']);
    r.result('done');`,
    { HARBOR_VERBOSE: '1' },
  );
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'done\n');
  assert.match(r.stderr, /progress\n==> noisy\nnoise\n/);
});

test('a failed step prints its tail and log path and is recorded', () => {
  const r = runScript(`
    r.run('first', process.execPath, ['-e', 'console.log("unrelated")']);
    r.run('broken', process.execPath, ['-e', 'for (let i = 0; i < 50; i++) console.log("out " + i); process.exit(3)']);`);
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /demo: broken failed \(exit 3\)/);
  assert.match(r.stderr, /out 49/);
  assert.doesNotMatch(r.stderr, /out 29\n|unrelated/);
  assert.match(r.stderr, /demo: log .*demo-.*\.log/);
  const record = JSON.parse(readFileSync(join(r.root, 'logs', 'script-failures.jsonl'), 'utf8'));
  assert.equal(record.script, 'demo');
  assert.equal(record.step, 'broken');
  assert.equal(record.status, 3);
  assert.ok(record.log);
});

test('a thrown error is recorded without a step', () => {
  const r = runScript(`throw new Error('no docker');`);
  assert.equal(r.status, 1);
  assert.equal(r.stderr, 'demo: no docker\n');
  const record = JSON.parse(readFileSync(join(r.root, 'logs', 'script-failures.jsonl'), 'utf8'));
  assert.equal(record.message, 'no docker');
});
