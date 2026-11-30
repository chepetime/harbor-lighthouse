import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { files, read, root } from './helpers.ts';

// Agents act on the paths and code names these documents put in backticks. A rename that leaves
// one behind sends the next agent to code that is not there. Learnings are left out: they record
// what was, and may name code that has since been removed.
const documents = [
  'AGENTS.md',
  ...files('apps/*/AGENTS.md'),
  ...files('docs/harnes/*.md').filter((f) => !/\/LEARNING_\d+_/.test(f)),
  ...files('.claude/skills/*/SKILL.md'),
];

const source = files('{apps,packages,scripts,tests}/**/*.{ts,tsx,mjs,json,proto}')
  .filter((f) => !f.includes('node_modules/'))
  .map(read)
  .join('\n');
const names = new Set(source.match(/[A-Za-z_$][\w$]*/g));

const PATH = /^[\w.@-]+(?:\/[\w.@[\]()-]+)+\.\w+(?::\d+(?:-\d+)?)?$/;
const CODE_NAME = /^(?:[a-z]+[A-Z]|[A-Z][a-z]+[A-Z])[A-Za-z0-9]*$/;

function ticks(markdown: string): string[] {
  return [...markdown.replace(/```[\s\S]*?```/g, '').matchAll(/`([^`\n]+)`/g)].map((m) => m[1]!.trim());
}

function missing(document: string): string[] {
  const gone: string[] = [];
  for (const tick of ticks(read(document))) {
    if (PATH.test(tick) && !tick.startsWith('node_modules/')) {
      const path = tick.replace(/:\d+(?:-\d+)?$/, '');
      if (!existsSync(resolve(root, path)) && !existsSync(resolve(root, dirname(document), path)))
        gone.push(tick);
    } else if (CODE_NAME.test(tick.replace(/\(\)$/, '')) && !names.has(tick.replace(/\(\)$/, '')))
      gone.push(tick);
  }
  return gone;
}

test('the documents agents act on are found', () => {
  assert.ok(
    documents.length > 3,
    'the document globs in tests/repo/doc-references.test.ts matched too few files',
  );
});

for (const document of documents) {
  test(`backticked paths and code names in ${document} exist`, () => {
    const gone = missing(document);
    assert.deepEqual(
      gone,
      [],
      `Rule: a path or code name in backticks in ${document} exists in this repository. ` +
        `Fix: name the current file or symbol, give the path from the repository root, or drop the reference. Missing: ${gone.join(', ')}`,
    );
  });
}
