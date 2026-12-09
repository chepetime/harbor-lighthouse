import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { root } from './helpers.ts';
// @ts-expect-error: a plain ESM hook script without type declarations.
import { checkCommand, parse } from '../../scripts/hooks/guard-large-output.mjs';

const hook = resolve(root, 'scripts/hooks/guard-large-output.mjs');
const dir = mkdtempSync(join(tmpdir(), 'guard-large-output-'));
writeFileSync(join(dir, 'small.ts'), 'export const a = 1;\n');
writeFileSync(join(dir, 'long.ts'), 'x\n'.repeat(600));
const refused = (command: string, cwd = dir) => checkCommand(command, cwd) !== '';

test('parse honours quotes, pipes and command lists', () => {
  assert.deepEqual(parse(`rg 'a|b' src | head -n 5 && cd x; cat "my file"`), [
    [
      ['rg', 'a|b', 'src'],
      ['head', '-n', '5'],
    ],
    [['cd', 'x']],
    [['cat', 'my file']],
  ]);
});

test('cat of a small file passes; of a large one is refused unless bounded or redirected', () => {
  assert.equal(refused('cat small.ts'), false);
  assert.equal(refused('cat long.ts'), true);
  assert.equal(refused(`cat ${join(dir, 'long.ts')}`, root), true);
  assert.equal(refused('cat long.ts | head -n 20'), false);
  assert.equal(refused('cat long.ts > /tmp/copy'), false);
  assert.equal(refused('cat pnpm-lock.yaml', root), true);
});

test('cd earlier in the command sets the directory for later reads', () => {
  assert.equal(refused(`cd ${dir} && cat long.ts`, root), true);
});

test('sed -n ranges are capped at 200 lines', () => {
  assert.equal(refused('sed -n 20,120p long.ts'), false);
  assert.equal(refused('sed -n 20,300p long.ts'), true);
  assert.equal(refused("sed -n '1,$p' long.ts"), true);
  assert.equal(refused('sed -n 500,$p long.ts'), false);
});

test('rg over the whole checkout must be bounded or scoped', () => {
  assert.equal(refused('rg -n createServer'), true);
  assert.equal(refused('rg -n createServer .'), true);
  assert.equal(refused('rg -n createServer packages/backend'), false);
  assert.equal(refused('rg -l createServer'), false);
  assert.equal(refused('rg -c createServer'), false);
  assert.equal(refused('rg -n createServer | head -n 40'), false);
  assert.equal(refused('rg -n -g "*.ts" -e createServer scripts'), false);
  assert.equal(refused('rg -n -g "*.ts" -e createServer'), true);
});

test('heredoc bodies are not read as commands', () => {
  assert.equal(refused("node - <<'EOF'\ncat long.ts\nrg -n x\nEOF\necho done"), false);
});

test('the opt-in marker lets a large output through', () => {
  assert.equal(refused('HARBOR_ALLOW_LARGE_OUTPUT=1 cat long.ts'), false);
});

test('the hook exits 2 with the reason for a refused command and 0 otherwise', () => {
  const { FACTORY_ALLOW_LARGE_READS: _, ...env } = process.env;
  const run = (command: string) =>
    spawnSync('node', [hook], {
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: dir }),
      encoding: 'utf8',
      env,
    });
  const blocked = run('cat long.ts');
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /guard-large-output: cat long\.ts: it has 600 lines/);
  assert.equal(run('cat small.ts').status, 0);
});
