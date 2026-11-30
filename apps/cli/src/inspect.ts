// Read-only commands that show the factory's state, for a person or an agent that debugs it:
// a ticket with its events, a PR review with what its turns did, the newest spans, and where the
// data lives. Tickets and spans come from the running backend; review files are read from disk,
// so `review diagnose` works while the backend is down.
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

type Call = (method: string, request: object) => Promise<{ json: string }>;

async function withBackend<T>(run: (call: Call) => Promise<T>): Promise<T> {
  const { backendCall, closeBackendClient } = await import('@factory/backend-client');
  try {
    return await run((method, request) =>
      (backendCall as unknown as (m: string, r: object, t?: number) => Promise<{ json: string }>)(
        method,
        request,
        30_000,
      ),
    );
  } finally {
    closeBackendClient();
  }
}

export function issueShow(project: string, key: string) {
  return withBackend(async (call) =>
    JSON.parse((await call('GetIssue', { project, json: JSON.stringify({ key }) })).json),
  );
}

export function issueList(project: string) {
  return withBackend(async (call) => JSON.parse((await call('ListIssues', { project, id: '' })).json));
}

export function spans(project: string, type: string, limit: number) {
  return withBackend(async (call) =>
    JSON.parse((await call('ListSpans', { project, json: JSON.stringify({ type, limit }) })).json),
  );
}

/** Where the factory keeps its data and logs, and whether a backend holds the lock. */
export function paths(root: string) {
  const lock = join(root, 'backend.lock');
  return {
    data_root: root,
    backend_lock: existsSync(lock) ? lock : null,
    logs: join(root, 'logs'),
    project_dir: join(root, '<project>'),
    // With storage.json, tickets and runs live in Postgres (read them with `issue show`, `task show`).
    storage: existsSync(join(root, 'storage.json')) ? 'postgres' : 'files',
    tasks: existsSync(join(root, 'storage.json')) ? null : join(root, '<project>', 'tasks', '<run-id>'),
    reviews: join(root, '<project>', 'reviews', '<pr-number>'),
    health: `http://127.0.0.1:${process.env.FACTORY_HEALTH_PORT ?? 4318}/health`,
    backend: process.env.FACTORY_BACKEND_ADDRESS ?? `127.0.0.1:${process.env.FACTORY_BACKEND_PORT ?? 4319}`,
  };
}

const REFUSAL = /requested permissions|haven't granted|requires approval|permission (?:was )?denied/i;

interface TurnFacts {
  turn: number;
  at?: string;
  label?: string;
  exit: string | null;
  permission_mode?: string;
  cli_version?: string;
  model?: string;
  tool_calls: number;
  failed_tool_calls: number;
  refused: string[];
  result?: string;
  cost_usd?: number;
}

/**
 * What each turn of a PR review did, from its files: exit code, permission mode, tool calls, the
 * calls a permission check refused, and the result. The same facts a person reads from the logs.
 */
export async function reviewDiagnose(root: string, project: string, number: number) {
  const dir = join(root, project, 'reviews', String(number));
  if (!existsSync(dir)) throw new Error(`No review files in ${dir}.`);
  const run = JSON.parse(await readFile(join(dir, 'run.json'), 'utf8')) as {
    url?: string;
    branch?: string;
    worktree?: string;
    started_at?: string;
    turns?: { at: string; label?: string; stopped?: boolean }[];
  };
  const files = await readdir(dir);
  const turns: TurnFacts[] = [];
  for (const [k, t] of (run.turns ?? []).entries()) {
    const facts: TurnFacts = {
      turn: k,
      at: t.at,
      ...(t.label ? { label: t.label } : {}),
      exit: files.includes(`turn-${k}.exit`)
        ? (await readFile(join(dir, `turn-${k}.exit`), 'utf8')).trim()
        : t.stopped
          ? 'stopped'
          : null,
      tool_calls: 0,
      failed_tool_calls: 0,
      refused: [],
    };
    const log = files.includes(`turn-${k}.jsonl`) ? await readFile(join(dir, `turn-${k}.jsonl`), 'utf8') : '';
    for (const line of log.split('\n')) {
      let e: Record<string, unknown>;
      try {
        e = JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (e.type === 'system' && e.subtype === 'init') {
        if (typeof e.permissionMode === 'string') facts.permission_mode = e.permissionMode;
        if (typeof e.claude_code_version === 'string') facts.cli_version = e.claude_code_version;
        if (typeof e.model === 'string') facts.model = e.model;
      }
      const content = (e.message as { content?: unknown } | undefined)?.content;
      if (e.type === 'assistant' && Array.isArray(content))
        facts.tool_calls += content.filter((c) => (c as { type?: string }).type === 'tool_use').length;
      if (e.type === 'user' && Array.isArray(content))
        for (const c of content as { type?: string; is_error?: boolean; content?: unknown }[]) {
          if (c.type !== 'tool_result' || !c.is_error) continue;
          facts.failed_tool_calls++;
          const text = typeof c.content === 'string' ? c.content : JSON.stringify(c.content);
          if (REFUSAL.test(text)) facts.refused.push(text.slice(0, 200));
        }
      if (e.type === 'result') {
        if (typeof e.subtype === 'string') facts.result = e.subtype;
        if (typeof e.total_cost_usd === 'number') facts.cost_usd = e.total_cost_usd;
      }
    }
    turns.push(facts);
  }
  return {
    dir,
    url: run.url,
    branch: run.branch,
    worktree: run.worktree,
    payload: files.includes('payload.json') ? join(dir, 'payload.json') : null,
    turns,
  };
}

type Usage = {
  input_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  output_tokens?: number;
};
type Block = {
  type?: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  content?: unknown;
};
type Event = Record<string, unknown> & { message?: { id?: string; usage?: Usage; content?: unknown } };
type ToolResult = { chars: number; tool: string; input: string };

const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);
const promptTokens = (u: Usage) =>
  (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);

/** Text length of a tool result, whether a string or a list of text blocks. */
function resultChars(content: unknown): number {
  if (typeof content === 'string') return content.length;
  if (!Array.isArray(content)) return 0;
  return (content as { text?: string }[]).reduce((n, b) => n + (b.text?.length ?? 0), 0);
}

/** Collects one turn's usage from its stream-json events. */
class TurnUsage {
  loaded?: Record<string, number>;
  first?: Usage;
  total: Usage = {};
  cost?: number;
  readonly calls = new Set<string>();
  readonly uses = new Map<string, { tool: string; input: string }>();
  readonly results: ToolResult[] = [];

  add(e: Event) {
    if (e.type === 'system' && e.subtype === 'init') this.init(e);
    else if (e.type === 'assistant') this.assistant(e);
    else if (e.type === 'user') this.user(e);
    else if (e.type === 'result') this.result(e);
  }

  private blocks(e: Event): Block[] {
    const content = e.message?.content;
    return Array.isArray(content) ? (content as Block[]) : [];
  }

  private init(e: Event) {
    const servers = Array.isArray(e.mcp_servers) ? (e.mcp_servers as { status?: string }[]) : [];
    this.loaded = {
      tools: count(e.tools),
      mcp_servers_connected: servers.filter((s) => s.status === 'connected').length,
      mcp_servers_listed: servers.length,
      skills: count(e.skills),
      slash_commands: count(e.slash_commands),
    };
  }

  // One model call streams as several assistant events that share a message id.
  private assistant(e: Event) {
    if (e.message?.id) this.calls.add(e.message.id);
    this.first ??= e.message?.usage;
    for (const c of this.blocks(e))
      if (c.type === 'tool_use' && c.id)
        this.uses.set(c.id, { tool: c.name ?? '?', input: JSON.stringify(c.input ?? {}).slice(0, 120) });
  }

  private user(e: Event) {
    for (const c of this.blocks(e)) {
      if (c.type !== 'tool_result') continue;
      const use = this.uses.get(c.tool_use_id ?? '') ?? { tool: '?', input: '' };
      this.results.push({ chars: resultChars(c.content), ...use });
    }
  }

  private result(e: Event) {
    if (e.usage) this.total = e.usage as Usage;
    if (typeof e.total_cost_usd === 'number') this.cost = e.total_cost_usd;
  }

  summary() {
    const largest = [...this.results].sort((a, b) => b.chars - a.chars).slice(0, 5);
    return {
      ...(this.loaded ? { loaded: this.loaded } : {}),
      model_calls: this.calls.size,
      ...(this.first ? { first_call_prompt_tokens: promptTokens(this.first) } : {}),
      input_tokens: this.total.input_tokens ?? 0,
      cache_write_tokens: this.total.cache_creation_input_tokens ?? 0,
      cache_read_tokens: this.total.cache_read_input_tokens ?? 0,
      output_tokens: this.total.output_tokens ?? 0,
      ...(this.cost === undefined ? {} : { cost_usd: this.cost }),
      tool_results: { count: this.results.length, chars: this.results.reduce((n, r) => n + r.chars, 0) },
      largest_tool_results: largest,
    };
  }
}

function parseEvent(line: string): Event | undefined {
  try {
    return JSON.parse(line) as Event;
  } catch {
    return undefined;
  }
}

/**
 * What each turn of a PR review loaded and spent, from its stream: tools, MCP servers, skills and
 * slash commands at start; model calls; the prompt size of the first call (the fixed cost every later
 * call re-reads from cache); token totals; and the largest tool results. For before/after
 * comparisons of prompt or tool changes.
 */
export async function reviewUsage(root: string, project: string, number: number) {
  const dir = join(root, project, 'reviews', String(number));
  if (!existsSync(dir)) throw new Error(`No review files in ${dir}.`);
  const run = JSON.parse(await readFile(join(dir, 'run.json'), 'utf8')) as { turns?: { label?: string }[] };
  const files = await readdir(dir);
  const turns = [];
  for (const [k, t] of (run.turns ?? []).entries()) {
    const name = `turn-${k}.jsonl`;
    const log = files.includes(name) ? await readFile(join(dir, name), 'utf8') : '';
    const usage = new TurnUsage();
    for (const line of log.split('\n')) {
      const e = parseEvent(line);
      if (e) usage.add(e);
    }
    turns.push({ turn: k, ...(t.label ? { label: t.label } : {}), ...usage.summary() });
  }
  return { dir, turns };
}
