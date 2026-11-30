#!/usr/bin/env node
// Comment rule: a comment says what the code cannot (a reason, a constraint, outside behavior, units
// or when a value is absent). History, measurements, plan tags, PR numbers and commented-out code go
// stale and repeat what git and the docs hold, so they fail `pnpm lint`. See docs/harnes/COMMENTS.md.
// Usage: node scripts/comment-check.mjs [files...]   (default: every tracked TS/JS source file)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));

const DIRECTIVE =
  /^\s*(@ts-|(eslint|oxlint)-|prettier-ignore|c8 |istanbul |@vitest-|@jsx|@type\b|<reference)/;
const RULES = [
  ['plan-tag', /\b(phase \d|ADR \d+|(baseline )?finding \d+|vision step \d+)\b/i],
  ['measurement', /\bmeasured (on|in|at)\b/i],
  ['pr-or-commit', /\b(PR|pull request) #\d+|\bcommit [0-9a-f]{7,40}\b/i],
  ['history', /\b(previously|originally|until recently|we (added|changed|decided|found|saw|tried))\b/i],
];
const CODE = /^\s*((const|let|var|import|export|return|await|throw)\s.*|[\w.$]+\(.*\);?|[\w.$]+ = .*;)\s*$/;

/** The comment ranges in a source text, read through the parser so strings and regexes are skipped. */
function comments(text, jsx) {
  const file = ts.createSourceFile(jsx ? 'x.tsx' : 'x.ts', text, ts.ScriptTarget.Latest, true);
  const seen = new Map();
  const add = (ranges) => {
    for (const r of ranges ?? []) seen.set(r.pos, r);
  };
  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.JsxText) return;
    add(ts.getLeadingCommentRanges(text, node.getFullStart()));
    add(ts.getTrailingCommentRanges(text, node.getEnd()));
    for (const child of node.getChildren(file)) visit(child);
  };
  visit(file);
  return [...seen.values()].sort((a, b) => a.pos - b.pos);
}

/** `{ line, rule, text }` for each comment that breaks the rule. */
export function commentViolations(text, jsx = false) {
  const found = [];
  for (const range of comments(text, jsx)) {
    const raw = text.slice(range.pos, range.end);
    const body = raw.replace(/^\/\/\/?|^\/\*\*?|\*\/$/g, '').replace(/^\s*\* ?/gm, '');
    if (DIRECTIVE.test(body)) continue;
    const line = text.slice(0, range.pos).split('\n').length;
    const rule =
      RULES.find(([, pattern]) => pattern.test(body))?.[0] ??
      (range.kind === ts.SyntaxKind.SingleLineCommentTrivia && CODE.test(body)
        ? 'commented-out-code'
        : undefined);
    if (rule) found.push({ line, rule, text: raw.replace(/\s+/g, ' ').slice(0, 120) });
  }
  return found;
}

function sourceFiles() {
  return execFileSync('git', ['-C', repo, 'ls-files', '*.ts', '*.tsx', '*.mts', '*.mjs'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter((f) => f && !/(^|\/)(node_modules|plain_modules)\/|protocol\/codex-cli-|\.d\.ts$/.test(f));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = process.argv.length > 2 ? process.argv.slice(2) : sourceFiles();
  const bad = files.flatMap((f) =>
    commentViolations(readFileSync(join(repo, f), 'utf8'), f.endsWith('x')).map((v) => ({ file: f, ...v })),
  );
  if (bad.length) {
    for (const v of bad) console.error(`${v.file}:${v.line} ${v.rule}: ${v.text}`);
    console.error(
      `comment-check: ${bad.length} comment(s) break the comment rule (docs/harnes/COMMENTS.md). ` +
        'Keep the reason a comment gives and drop the history, measurement, tag or dead code; ' +
        'history belongs in the commit message, measurements in docs/harnes/LEARNINGS.md.',
    );
    process.exit(1);
  }
  console.log(`comment-check: ${files.length} files, every comment follows the rule.`);
}
