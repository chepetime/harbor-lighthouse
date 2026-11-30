#!/usr/bin/env node
// Claude Code PreToolUse hook (Read): refuses a whole-file read of a generated file or of one over
// 500 lines or 64 KB, because the full text then rides along in every later model call. A read
// that passes offset or limit always goes through. FACTORY_ALLOW_LARGE_READS=1 disables the guard.
import { readFileSync, statSync } from 'node:fs';
import { extname } from 'node:path';

const MAX_LINES = 500;
const MAX_BYTES = 64 * 1024;
// The Read tool renders these as images or pages rather than as text lines.
const NON_TEXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.pdf', '.ipynb']);
const GENERATED = [
  /(^|\/)pnpm-lock\.yaml$/,
  /(^|\/)packages\/backend-client\/src\/descriptor\.json$/,
  /\/test\/fixtures\/[^/]+\.jsonl$/,
  /(^|\/)(complexity|file-size)-baseline\.json$/,
  /\.min\.(js|css)$/,
  /\.map$/,
  /(^|\/)(dist|\.next|node_modules|coverage)\//,
];

if (process.env.FACTORY_ALLOW_LARGE_READS === '1') process.exit(0);
let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}
const params = input.tool_input ?? {};
const file = params.file_path;
if (input.tool_name !== 'Read' || typeof file !== 'string') process.exit(0);
if (params.offset != null || params.limit != null) process.exit(0);
if (NON_TEXT.has(extname(file).toLowerCase())) process.exit(0);

let reason = '';
if (GENERATED.some((pattern) => pattern.test(file))) {
  reason = 'it is generated or vendored';
} else {
  let size = 0;
  try {
    const stat = statSync(file);
    if (!stat.isFile()) process.exit(0);
    size = stat.size;
  } catch {
    process.exit(0);
  }
  if (size > MAX_BYTES) {
    reason = `it is ${Math.round(size / 1024)} KB (limit ${MAX_BYTES / 1024} KB)`;
  } else {
    let lines = 0;
    for (const byte of readFileSync(file)) if (byte === 10) lines += 1;
    if (lines > MAX_LINES) reason = `it has ${lines} lines (limit ${MAX_LINES})`;
  }
}
if (!reason) process.exit(0);
process.stderr.write(
  `guard-large-reads: not reading all of ${file} because ${reason}. ` +
    `Find the part you need with \`rg -n <symbol> ${file}\`, then Read it with offset and limit. ` +
    `If the whole file is really needed, read it in ranges.\n`,
);
process.exit(2);
