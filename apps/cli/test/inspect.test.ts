import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { paths, reviewDiagnose, reviewUsage } from '../src/inspect.ts';

test('review diagnose reads each turn: exit, permission mode, tool calls, refused calls and result', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'factory-inspect-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'demo', 'reviews', '4');
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, 'run.json'),
    JSON.stringify({
      url: 'u',
      branch: 'b',
      worktree: '/w',
      turns: [{ at: 'a', label: 'Review' }, { at: 'b' }],
    }),
  );
  await writeFile(join(dir, 'turn-0.exit'), '0\n');
  await writeFile(
    join(dir, 'turn-0.jsonl'),
    [
      {
        type: 'system',
        subtype: 'init',
        permissionMode: 'default',
        claude_code_version: '2.1.323',
        model: 'opus',
      },
      {
        type: 'assistant',
        message: { content: [{ type: 'tool_use' }, { type: 'tool_use' }, { type: 'text' }] },
      },
      {
        type: 'user',
        message: {
          content: [
            {
              type: 'tool_result',
              is_error: true,
              content:
                "Claude requested permissions to write to payload.json, but you haven't granted it yet.",
            },
            { type: 'tool_result', is_error: true, content: 'grep: no such file' },
            { type: 'tool_result', content: 'ok' },
          ],
        },
      },
      'not json',
      { type: 'result', subtype: 'success', total_cost_usd: 0.79 },
    ]
      .map((l) => (typeof l === 'string' ? l : JSON.stringify(l)))
      .join('\n'),
  );
  const d = await reviewDiagnose(root, 'demo', 4);
  assert.equal(d.payload, null);
  assert.deepEqual(d.turns[0], {
    turn: 0,
    at: 'a',
    label: 'Review',
    exit: '0',
    permission_mode: 'default',
    cli_version: '2.1.323',
    model: 'opus',
    tool_calls: 2,
    failed_tool_calls: 2,
    refused: ["Claude requested permissions to write to payload.json, but you haven't granted it yet."],
    result: 'success',
    cost_usd: 0.79,
  });
  assert.equal(d.turns[1]!.exit, null, 'a turn without an exit file is still running or was cut');
  await assert.rejects(reviewDiagnose(root, 'demo', 5), /No review files/);
});

test('review usage reports what each turn loaded and spent, and its largest tool results', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'factory-usage-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'demo', 'reviews', '7');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'run.json'), JSON.stringify({ turns: [{ at: 'a', label: 'Review' }] }));
  const usage = (create: number, read: number) => ({
    input_tokens: 2,
    cache_creation_input_tokens: create,
    cache_read_input_tokens: read,
    output_tokens: 5,
  });
  await writeFile(
    join(dir, 'turn-0.jsonl'),
    [
      {
        type: 'system',
        subtype: 'init',
        tools: ['Bash', 'Read'],
        mcp_servers: [
          { name: 'factory', status: 'connected' },
          { name: 'x', status: 'needs-auth' },
        ],
        skills: [],
        slash_commands: ['/a'],
      },
      // One model call streams as several events with the same message id.
      {
        type: 'assistant',
        message: {
          id: 'm1',
          usage: usage(30_000, 0),
          content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'git diff' } }],
        },
      },
      {
        type: 'assistant',
        message: {
          id: 'm1',
          usage: usage(30_000, 0),
          content: [{ type: 'tool_use', id: 't2', name: 'Read', input: { file_path: '/a.ts' } }],
        },
      },
      {
        type: 'user',
        message: {
          content: [
            { type: 'tool_result', tool_use_id: 't1', content: 'x'.repeat(900) },
            { type: 'tool_result', tool_use_id: 't2', content: [{ type: 'text', text: 'y'.repeat(100) }] },
          ],
        },
      },
      {
        type: 'assistant',
        message: { id: 'm2', usage: usage(1_000, 30_000), content: [{ type: 'text', text: 'done' }] },
      },
      {
        type: 'result',
        subtype: 'success',
        total_cost_usd: 0.5,
        num_turns: 2,
        usage: {
          input_tokens: 4,
          cache_creation_input_tokens: 31_000,
          cache_read_input_tokens: 30_000,
          output_tokens: 10,
        },
      },
    ]
      .map((l) => JSON.stringify(l))
      .join('\n'),
  );
  const u = await reviewUsage(root, 'demo', 7);
  assert.deepEqual(u.turns[0], {
    turn: 0,
    label: 'Review',
    loaded: { tools: 2, mcp_servers_connected: 1, mcp_servers_listed: 2, skills: 0, slash_commands: 1 },
    model_calls: 2,
    first_call_prompt_tokens: 30_002,
    input_tokens: 4,
    cache_write_tokens: 31_000,
    cache_read_tokens: 30_000,
    output_tokens: 10,
    cost_usd: 0.5,
    tool_results: { count: 2, chars: 1_000 },
    largest_tool_results: [
      { chars: 900, tool: 'Bash', input: '{"command":"git diff"}' },
      { chars: 100, tool: 'Read', input: '{"file_path":"/a.ts"}' },
    ],
  });
  await assert.rejects(reviewUsage(root, 'demo', 8), /No review files/);
});

test('paths names the data root, lock and folders', () => {
  const p = paths('/data');
  assert.equal(p.data_root, '/data');
  assert.equal(p.reviews, '/data/<project>/reviews/<pr-number>');
});
