import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { storageFor } from '@factory/adapters-data';
import { ProjectSettingsService } from '../src/settings.ts';

test('settings default, save without empty fields, and detection proposes without saving', async (t) => {
  const base = await mkdtemp(join(tmpdir(), 'factory-settings-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, 'data');
  const storage = storageFor(root);
  await storage.projects.add('app', base);
  let answer: unknown = {
    display_name: 'App',
    icon: '🗳️',
    task_manager: { kind: 'jira', cli: 'acli', read_ticket: 'acli jira workitem view {key}' },
    summary: 'Jira via acli, documented in AGENTS.md.',
    evidence: ['AGENTS.md'],
  };
  const seen: string[] = [];
  const settings = new ProjectSettingsService(root, storage, storage.projects, async (repo) => {
    seen.push(repo);
    return answer;
  });

  assert.deepEqual(await settings.get('app'), {
    task_manager: { kind: 'none' },
    tending: { enabled: true, answer_threads: true, trusted_logins: [] },
  });
  const proposal = await settings.detect({ project: 'app' });
  assert.deepEqual(seen, [base]);
  assert.equal(proposal.task_manager.cli, 'acli');
  assert.deepEqual(await settings.get('app'), {
    task_manager: { kind: 'none' },
    tending: { enabled: true, answer_threads: true, trusted_logins: [] },
  });

  const saved = await settings.save({
    project: 'app',
    json: JSON.stringify({
      display_name: 'App',
      icon: '',
      task_manager: { ...proposal.task_manager, notes: '' },
    }),
  });
  assert.equal(saved.icon, undefined);
  assert.equal(saved.task_manager.notes, undefined);
  assert.deepEqual((await settings.get('app')).task_manager, proposal.task_manager);

  await assert.rejects(settings.save({ project: 'missing', json: '{}' }), /not found/);
  await assert.rejects(
    settings.save({ project: 'app', json: JSON.stringify({ icon: 'way too long icon' }) }),
  );
  answer = { nonsense: true };
  await assert.rejects(settings.detect({ project: 'app' }), /unexpected answer/);
});

test('detection proposes GitHub Issues with gh defaults when no tracker is documented and origin is GitHub', async (t) => {
  const base = await mkdtemp(join(tmpdir(), 'factory-settings-github-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, 'data');
  const github = join(base, 'github');
  const plain = join(base, 'plain');
  for (const [dir, remote] of [
    [github, 'git@github.com:acme/app.git'],
    [plain, 'https://gitlab.com/acme/app.git'],
  ] as const) {
    await mkdir(dir);
    execFileSync('git', ['init', '-q', dir]);
    execFileSync('git', ['remote', 'add', 'origin', remote], { cwd: dir });
  }
  const storage = storageFor(root);
  await storage.projects.add('github', github);
  await storage.projects.add('plain', plain);
  let manager: object = { kind: 'none' };
  const settings = new ProjectSettingsService(root, storage, storage.projects, async () => ({
    display_name: 'App',
    icon: '🗳️',
    task_manager: manager,
    summary: 'Work is tracked in TODO.md.',
    evidence: [],
  }));

  const proposed = await settings.detect({ project: 'github' });
  assert.equal(proposed.task_manager.kind, 'github');
  assert.equal(proposed.task_manager.project_key, 'acme/app');
  assert.equal(proposed.task_manager.cli, 'gh');
  assert.match(proposed.task_manager.list_tickets!, /^gh issue list --state open/);
  assert.match(
    proposed.summary,
    /^Work is tracked in TODO\.md\. No tracker is documented, but origin is GitHub \(acme\/app\)/,
  );
  assert.equal((await settings.detect({ project: 'plain' })).task_manager.kind, 'none');

  manager = { kind: 'github', list_tickets: 'gh issue list --label ready --json number,title' };
  const partial = await settings.detect({ project: 'github' });
  assert.equal(partial.task_manager.list_tickets, 'gh issue list --label ready --json number,title');
  assert.match(partial.task_manager.create_ticket!, /^gh issue create/);
  assert.equal(partial.summary, 'Work is tracked in TODO.md.');

  manager = { kind: 'jira', cli: 'acli' };
  assert.deepEqual((await settings.detect({ project: 'github' })).task_manager, {
    kind: 'jira',
    cli: 'acli',
  });
});

test('a picked accent is saved and read back; an empty one goes back to the name color', async (t) => {
  const base = await mkdtemp(join(tmpdir(), 'factory-settings-accent-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, 'data');
  const storage = storageFor(root);
  await storage.projects.add('app', base);
  const settings = new ProjectSettingsService(root, storage, storage.projects, async () => ({}));
  await settings.save({ project: 'app', json: JSON.stringify({ accent: '#14b8a6' }) });
  assert.equal((await settings.get('app')).accent, '#14b8a6');
  await settings.save({ project: 'app', json: JSON.stringify({ accent: '' }) });
  assert.equal((await settings.get('app')).accent, undefined, 'stored as absent');
  await assert.rejects(settings.save({ project: 'app', json: JSON.stringify({ accent: 'teal' }) }));
});
