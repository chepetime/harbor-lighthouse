// What counts as too large to put whole into an agent's context. Shared by the Read and Bash guards,
// because the full text of a read rides along in every later model call of the session.
import { readFileSync, statSync } from 'node:fs';

export const MAX_LINES = 500;
export const MAX_BYTES = 64 * 1024;
const GENERATED = [
  /(^|\/)pnpm-lock\.yaml$/,
  /(^|\/)packages\/backend-client\/src\/descriptor\.json$/,
  /\/test\/fixtures\/[^/]+\.jsonl$/,
  /(^|\/)(complexity|file-size)-baseline\.json$/,
  /\.min\.(js|css)$/,
  /\.map$/,
  /(^|\/)(dist|\.next|node_modules|coverage)\//,
];

/** Why reading all of `file` is refused, or '' when it is fine (or not a readable file). */
export function largeFileReason(file) {
  if (GENERATED.some((pattern) => pattern.test(file))) return 'it is generated or vendored';
  let size;
  try {
    const stat = statSync(file);
    if (!stat.isFile()) return '';
    size = stat.size;
  } catch {
    return '';
  }
  if (size > MAX_BYTES) return `it is ${Math.round(size / 1024)} KB (limit ${MAX_BYTES / 1024} KB)`;
  let lines = 0;
  for (const byte of readFileSync(file)) if (byte === 10) lines += 1;
  return lines > MAX_LINES ? `it has ${lines} lines (limit ${MAX_LINES})` : '';
}
