#!/usr/bin/env node
// Claude Code PreToolUse hook (Bash): refuses commands that would print a large amount of text into
// the session, where it rides along in every later model call. It closes the Bash route around the
// Read guard: `cat` of a large or generated file, a `sed -n` range over 200 lines, and an `rg` over
// the whole checkout that lists every match. A pipeline ending in head, tail or wc, output sent to a
// file, and `HARBOR_ALLOW_LARGE_OUTPUT=1` in the command all pass. FACTORY_ALLOW_LARGE_READS=1
// disables the guard.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { largeFileReason } from './large-file.mjs';

export const MAX_SED_LINES = 200;
const BOUNDING = new Set(['head', 'tail', 'wc']);
const RG_BOUNDED = new Set([
  '-l',
  '-c',
  '-q',
  '--files',
  '--files-with-matches',
  '--count',
  '--quiet',
  '--count-matches',
]);
const RG_TAKES_VALUE = new Set([
  '-g',
  '--glob',
  '--iglob',
  '-t',
  '--type',
  '-T',
  '--type-not',
  '-e',
  '--regexp',
  '-f',
  '--file',
  '-A',
  '-B',
  '-C',
  '--after-context',
  '--before-context',
  '--context',
  '-M',
  '--max-columns',
  '-r',
  '--replace',
  '--sort',
  '--sortr',
  '-j',
  '--threads',
  '--max-depth',
  '-d',
]);

/** Removes heredoc bodies, so the text they carry is not read as commands. */
function stripHeredocs(command) {
  const lines = command.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    const match = /<<-?\s*['"]?([A-Za-z_][\w-]*)['"]?/.exec(lines[i]);
    if (!match) continue;
    while (i + 1 < lines.length && lines[i + 1].trim() !== match[1]) i++;
    i++;
  }
  return out.join('\n');
}

// Groups: blanks, an operator, a single-quoted, a double-quoted, an escaped character, a bare word.
const TOKEN = /([^\S\n]+)|(\|\||&&|[;\n|])|'([^']*)'|"((?:\\.|[^"\\])*)"|\\(.)|([^\s'"\\|;&]+|&)/g;

/** Splits a command into lists of pipeline stages, each a list of words, honouring quotes. */
export function parse(command) {
  const lists = [[[]]];
  let word = null;
  const end = () => {
    if (word !== null) lists.at(-1).at(-1).push(word);
    word = null;
  };
  for (const [, blank, op, single, double, escaped, bare] of stripHeredocs(command).matchAll(TOKEN)) {
    if (blank) end();
    else if (op) {
      end();
      if (op === '|') lists.at(-1).push([]);
      else lists.push([[]]);
    } else word = (word ?? '') + (single ?? double?.replace(/\\(.)/g, '$1') ?? escaped ?? bare);
  }
  end();
  return lists.map((pipeline) => pipeline.filter((words) => words.length)).filter((p) => p.length);
}

const expand = (path, cwd) => resolve(cwd, path.startsWith('~/') ? `${homedir()}${path.slice(1)}` : path);
const writesStdoutToFile = (words) =>
  words.some((w, i) => /^1?>{1,2}/.test(w) && !/^1?>&/.test(w) && (w.length > 2 || words[i + 1]));

function catReason(args, cwd) {
  for (const arg of args) {
    if (arg.startsWith('-') || arg.includes('$') || arg.startsWith('<')) continue;
    const file = expand(arg, cwd);
    const reason = largeFileReason(file);
    if (reason)
      return `cat ${arg}: ${reason}. Use \`rg -n <symbol> ${arg}\`, then Read it with offset and limit, or \`sed -n A,Bp\` up to ${MAX_SED_LINES} lines.`;
  }
  return '';
}

function sedReason(args, cwd) {
  if (!args.includes('-n')) return '';
  const script = args.find((arg) => /^\d+,(\d+|\$)p$/.test(arg));
  if (!script) return '';
  const [from, to] = script.slice(0, -1).split(',');
  let last = Number(to);
  if (to === '$') {
    const file = args.at(-1);
    try {
      last = readFileSync(expand(file, cwd), 'utf8').split('\n').length;
    } catch {
      return '';
    }
  }
  const lines = last - Number(from) + 1;
  return lines > MAX_SED_LINES
    ? `sed -n ${script} prints ${lines} lines (limit ${MAX_SED_LINES}). Find the part you need with \`rg -n\`, then print a smaller range.`
    : '';
}

function rgReason(args) {
  if (
    args.some(
      (arg) => RG_BOUNDED.has(arg) || /^-[a-zA-Z]*[lcq][a-zA-Z]*$/.test(arg) || /^(-m|--max-count)/.test(arg),
    )
  )
    return '';
  const positional = [];
  let patternGiven = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-e' || arg === '--regexp' || arg === '-f' || arg === '--file') patternGiven = true;
    if (RG_TAKES_VALUE.has(arg)) i++;
    else if (!arg.startsWith('-')) positional.push(arg);
  }
  const paths = patternGiven ? positional : positional.slice(1);
  const wide = paths.length === 0 || paths.some((path) => path === '.' || path === './');
  return wide
    ? 'rg over the whole checkout prints every match. Run it with -l or -c first, scope it to the owning package, or end the pipeline with `| head -n 40`. For a broad search, use the explore-haiku agent.'
    : '';
}

/** Why a Bash command is refused, or '' when it may run. */
export function checkCommand(command, cwd) {
  if (/\bHARBOR_ALLOW_LARGE_OUTPUT=1\b/.test(command)) return '';
  let dir = cwd;
  for (const pipeline of parse(command)) {
    const [first] = pipeline;
    const [name, ...args] = first;
    if (name === 'cd' && args[0] && !args[0].includes('$')) {
      dir = expand(args[0], dir);
      continue;
    }
    const bounded =
      pipeline.slice(1).some(([stage]) => BOUNDING.has(stage)) || writesStdoutToFile(pipeline.at(-1));
    if (bounded) continue;
    const reason =
      name === 'cat'
        ? catReason(args, dir)
        : name === 'sed'
          ? sedReason(args, dir)
          : name === 'rg'
            ? rgReason(args)
            : '';
    if (reason) return reason;
  }
  return '';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.env.FACTORY_ALLOW_LARGE_READS === '1') process.exit(0);
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    process.exit(0);
  }
  const command = input.tool_input?.command;
  if (input.tool_name !== 'Bash' || typeof command !== 'string') process.exit(0);
  const reason = checkCommand(command, input.cwd ?? process.cwd());
  if (!reason) process.exit(0);
  process.stderr.write(
    `guard-large-output: ${reason} Add HARBOR_ALLOW_LARGE_OUTPUT=1 to the command when all of it is needed.\n`,
  );
  process.exit(2);
}
