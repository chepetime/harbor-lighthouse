import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commentViolations } from './comment-check.mjs';

const rules = (text, jsx = false) => commentViolations(text, jsx).map((v) => `${v.line} ${v.rule}`);

test('history, measurements, plan tags, PR numbers and commented-out code are reported', () => {
  const source = [
    '// The runner for phase 2 of the roadmap.',
    'const a = 1; // ADR 0005 says so',
    '/** Measured on change-elections: 111 tools became 25. */',
    '// Fixed in PR #27 after commit 1a2b3c4d.',
    '// const old = compute();',
    '// return value;',
    '// We added this because the old path failed.',
    'export const b = 2;',
  ].join('\n');
  assert.deepEqual(rules(source), [
    '1 plan-tag',
    '2 plan-tag',
    '3 measurement',
    '4 pr-or-commit',
    '5 commented-out-code',
    '6 commented-out-code',
    '7 history',
  ]);
});

test('reasons, constraints, units and directives pass, and strings are not comments', () => {
  const source = [
    '#!/usr/bin/env node',
    '// Sandboxes read the data root from the environment, so it must be the resolved path.',
    '/** Seconds; absent when the source gives no timing. */',
    '// @ts-expect-error the SDK types lag the CLI',
    '// oxlint-disable-next-line no-console',
    '// What the change is measured against: the base on origin.',
    "const s = '// phase 2 of the roadmap';",
    'const t = `/* ADR 0005 */`;',
    'const r = /\\/\\/ PR #1/;',
  ].join('\n');
  assert.deepEqual(rules(source), []);
});

test('JSX comments are read in .tsx files', () => {
  assert.deepEqual(rules('const x = <div>{/* phase 3 */}</div>;', true), ['1 plan-tag']);
});
