#!/usr/bin/env node
// Claude Code PreToolUse hook (Read): refuses a whole-file read of a generated file or of one over
// 500 lines or 64 KB, because the full text then rides along in every later model call. A read
// that passes offset or limit always goes through. FACTORY_ALLOW_LARGE_READS=1 disables the guard.
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { largeFileReason } from './large-file.mjs';

// The Read tool renders these as images or pages rather than as text lines.
const NON_TEXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.pdf', '.ipynb']);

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

const reason = largeFileReason(file);
if (!reason) process.exit(0);
process.stderr.write(
  `guard-large-reads: not reading all of ${file} because ${reason}. ` +
    `Find the part you need with \`rg -n <symbol> ${file}\`, then Read it with offset and limit. ` +
    `If the whole file is really needed, read it in ranges.\n`,
);
process.exit(2);
