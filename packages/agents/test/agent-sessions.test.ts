import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AgentProfile, type IssueView, type TaskRecord } from '@factory/core';
import { buildAgentSession } from '../src/agent-sessions.ts';

const at = '2026-11-26T00:00:00.000Z';
const agent = AgentProfile.parse({ id: 'devin', name: 'Devin', created_at: at, updated_at: at });
const issue = { key: 'FE-1', title: 'Add it', description: 'Add it.', comments: [] } as unknown as IssueView;
const issues = { get: async () => issue, comment: async () => issue, setStatus: async () => issue };
const task = { id: 'FE-1', project: 'demo', agent_session: 'sess-1' } as unknown as TaskRecord;
const profile = { test: 'pnpm test', full_check: 'pnpm check', forbidden_paths: [] };

test("Factory's fix message reaches the agent as Factory's, not as a person's reply", async () => {
  const person = await buildAgentSession({ task, reply: 'Rename it', agent, issues, profile });
  assert.match(person.prompt, /^The person replied on FE-1:\n\nRename it/);
  const factory = await buildAgentSession({
    task,
    reply: 'Verification failed',
    from: 'factory',
    agent,
    issues,
    profile,
  });
  assert.match(factory.prompt, /^Factory on FE-1:\n\nVerification failed/);
  assert.doesNotMatch(factory.prompt, /person replied/);
});

test("every task session states Factory's gates before the agent starts", async () => {
  const { systemPrompt } = await buildAgentSession({ task, agent, issues, profile });
  assert.match(systemPrompt, /400 non-test lines/);
  assert.match(systemPrompt, /weakens tests/);
  assert.match(systemPrompt, /check_change/);
  assert.match(systemPrompt, /delegate/);
  assert.match(systemPrompt, /background/);
});

test('the task text says which tickets it builds on: merged, or stacked on the open PR branch', async () => {
  const blocked = { ...issue, key: 'FE-22', blocked_by: ['FE-21'] } as unknown as IssueView;
  const board = { ...issues, get: async () => blocked };
  const fresh = { id: 'run-22', project: 'demo' } as unknown as TaskRecord;
  const merged = await buildAgentSession({ task: fresh, agent, issues: board, profile });
  assert.match(merged.prompt, /This ticket builds on FE-21 \(merged\)\./);
  const stacked = await buildAgentSession({
    task: { ...fresh, stack_on: 'factory/run-21' },
    agent,
    issues: board,
    profile,
  });
  assert.match(
    stacked.prompt,
    /This ticket builds on FE-21 \(stacked on its open PR branch factory\/run-21\)\./,
  );
  const none = { ...issue, blocked_by: [] } as unknown as IssueView;
  const alone = await buildAgentSession({
    task: fresh,
    agent,
    issues: { ...issues, get: async () => none },
    profile,
  });
  assert.doesNotMatch(alone.prompt, /builds on/);
});

test('linked ticket context reaches fresh and resumed agents even if one lookup fails', async () => {
  const github = 'https://github.com/owner/repo/issues/';
  const linked = {
    ...issue,
    blocked_by: [],
    remote_tickets: [
      { key: '#47', url: github + '47' },
      { key: '#48', url: github + '48' },
      { key: 'OTHER-1', title: 'Another tracker' },
    ],
  };
  const input = {
    agent,
    issues: { ...issues, get: async () => linked },
    profile,
    readIssueBody: async (url: string) => {
      if (url === github + '47') return 'Stage the policies and render sample disclosures.';
      throw new Error('Private authentication error');
    },
  };
  const fresh = await buildAgentSession({ ...input, task: { ...task, agent_session: undefined } });
  const resumed = await buildAgentSession({
    ...input,
    task: { ...task, agent_session_provider: 'claude' },
    reply: 'Continue with the issue requirements.',
  });
  for (const { prompt } of [fresh, resumed]) {
    assert.match(prompt, /external source material/);
    assert.match(prompt, /Stage the policies and render sample disclosures/);
    assert.match(prompt, /#48 .*\n\(Factory could not load the GitHub issue body\.\)/);
    assert.match(prompt, /OTHER-1 Another tracker/);
    assert.doesNotMatch(prompt, /Private authentication error/);
  }
  assert.match(resumed.prompt, /Continue with the issue requirements/);
});
