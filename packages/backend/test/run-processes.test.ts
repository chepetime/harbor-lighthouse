import assert from 'node:assert/strict';
import { test } from 'node:test';
import { elapsedSeconds, pidsIn, processesIn, tidyProcesses } from '../src/run-processes.ts';

const W = '/data/Harbor/worktrees/abc';

test('pidsIn keeps processes whose working directory is the worktree or below it', () => {
  const lsof = [
    'p10',
    'fcwd',
    `n${W}`,
    'p11',
    'fcwd',
    `n${W}/apps/web`,
    'p12',
    'fcwd',
    `n${W}-other`,
    'p13',
    'n/tmp',
  ].join('\n');
  assert.deepEqual(pidsIn(lsof, `${W}/`), [10, 11]);
});

test('elapsedSeconds reads ps elapsed times', () => {
  assert.equal(elapsedSeconds('02:16'), 136);
  assert.equal(elapsedSeconds('1:02:03'), 3723);
  assert.equal(elapsedSeconds('01-03:09:46'), 97_786);
});

test('tidyProcesses drops the agent, shell wrappers and repeating relays, and nests the rest', () => {
  const ps = [
    '93192 79252 19:11 /repo/node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude --output-format stream-json --verbose',
    "39972 93192 02:34 /bin/zsh -c source /Users/you/.claude/shell-snapshots/snapshot-zsh.sh 2>/dev/null || true && pnpm run test 2>&1 | grep -E '^ℹ'",
    '40540 39972 02:16 pnpm run test',
    '40541 39972 02:16 grep --color=auto -E ^ℹ (pass|fail)',
    '40544 40540 02:16 /Users/you/Library/pnpm/store/links/pnpm/pnpm run test',
    "40554 40540 02:16 sh -c trap '' INT TERM HUP\\012groups=' '\\012while read -r line; do",
    '40555 40544 02:16 sh -c trap \'if [ "$?" -eq 130 ]; then trap - INT; fi\' INT; node --test',
    '40566 40555 02:16 /opt/homebrew/bin/node --test --test-reporter=spec packages/*/test/**/*.test.ts',
  ].join('\n');
  assert.deepEqual(tidyProcesses(ps), [
    { pid: 40540, elapsed_s: 136, command: 'pnpm run test', depth: 0 },
    { pid: 40541, elapsed_s: 136, command: 'grep --color=auto -E ^ℹ (pass|fail)', depth: 0 },
    {
      pid: 40566,
      elapsed_s: 136,
      command: '/opt/homebrew/bin/node --test --test-reporter=spec packages/*/test/**/*.test.ts',
      depth: 1,
    },
  ]);
});

test('processesIn shows none when lsof is missing or finds nothing, and shares one answer per second', async () => {
  let calls = 0;
  const missing = async () => {
    calls++;
    throw new Error('spawn lsof ENOENT');
  };
  assert.deepEqual(await processesIn('/nowhere-a', missing), []);
  assert.deepEqual(await processesIn('/nowhere-a', missing), []);
  assert.equal(calls, 1);
  const found = async (command: string) =>
    command === 'lsof'
      ? { code: 0, stdout: `p40540\nn/nowhere-b\n`, stderr: '' }
      : { code: 0, stdout: '40540 1 00:05 pnpm run test\n', stderr: '' };
  assert.deepEqual(await processesIn('/nowhere-b', found as never), [
    { pid: 40540, elapsed_s: 5, command: 'pnpm run test', depth: 0 },
  ]);
});
