import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { root } from './helpers.ts';

const hook = resolve(root, 'scripts/hooks/guard-large-reads.mjs');
const dir = mkdtempSync(join(tmpdir(), 'guard-large-reads-'));
const small = join(dir, 'small.ts');
const long = join(dir, 'long.ts');
const wide = join(dir, 'wide.json');
writeFileSync(small, 'export const a = 1;\n');
writeFileSync(long, 'x\n'.repeat(501));
writeFileSync(wide, 'x'.repeat(70 * 1024));

function run(toolInput: Record<string, unknown>, env: Record<string, string> = {}) {
  const { FACTORY_ALLOW_LARGE_READS: _, ...base } = process.env;
  return spawnSync('node', [hook], {
    input: JSON.stringify({ tool_name: 'Read', tool_input: toolInput }),
    encoding: 'utf8',
    env: { ...base, ...env },
  });
}

test('a whole read of a small file passes', () => {
  assert.equal(run({ file_path: small }).status, 0);
});

test('a whole read over 500 lines is refused with a bounded-read hint', () => {
  const result = run({ file_path: long });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /501 lines/);
  assert.match(result.stderr, /offset and limit/);
});

test('a whole read over 64 KB is refused', () => {
  assert.equal(run({ file_path: wide }).status, 2);
});

test('a generated file is refused even when it does not exist locally', () => {
  assert.equal(run({ file_path: join(root, 'pnpm-lock.yaml') }).status, 2);
});

test('offset or limit makes any read pass', () => {
  assert.equal(run({ file_path: long, offset: 1, limit: 50 }).status, 0);
  assert.equal(run({ file_path: long, limit: 50 }).status, 0);
});

test('FACTORY_ALLOW_LARGE_READS=1 disables the guard', () => {
  assert.equal(run({ file_path: long }, { FACTORY_ALLOW_LARGE_READS: '1' }).status, 0);
});

test('missing files and images pass through to the Read tool', () => {
  assert.equal(run({ file_path: join(dir, 'missing.ts') }).status, 0);
  assert.equal(run({ file_path: join(dir, 'shot.png') }).status, 0);
});
