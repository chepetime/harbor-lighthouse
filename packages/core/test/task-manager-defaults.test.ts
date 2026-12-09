import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TaskManager, githubRepoOf, switchTaskManagerKind, withTaskManagerDefaults } from '../src/index.ts';

test('GitHub defaults fill only the empty fields; kinds without a known CLI stay as they are', () => {
  const filled = withTaskManagerDefaults(
    TaskManager.parse({ kind: 'github', list_tickets: 'gh issue list --label bug' }),
  );
  assert.equal(filled.cli, 'gh');
  assert.equal(filled.list_tickets, 'gh issue list --label bug');
  assert.match(filled.create_ticket!, /^gh issue create --title "\{summary\}" --body "\{description\}"$/);
  assert.match(filled.read_ticket!, /^gh issue view \{key\} /);
  const jira = TaskManager.parse({ kind: 'jira' });
  assert.deepEqual(withTaskManagerDefaults(jira), jira);
  assert.deepEqual(withTaskManagerDefaults(TaskManager.parse({})), TaskManager.parse({}));
});

test('githubRepoOf reads owner/repo from https, ssh and scp-like remotes, and nothing else', () => {
  for (const remote of [
    'https://github.com/acme/app.git',
    'https://github.com/acme/app',
    'https://token@github.com/acme/app.git',
    'git@github.com:acme/app.git',
    'ssh://git@github.com/acme/app.git',
    ' git@github.com:acme/app\n',
  ])
    assert.equal(githubRepoOf(remote), 'acme/app', remote);
  assert.equal(githubRepoOf('https://github.com/acme/my.app.git'), 'acme/my.app');
  for (const remote of [
    'https://gitlab.com/acme/app.git',
    'https://github.com/acme',
    'https://evilgithub.com/a/b',
    '',
    undefined,
  ])
    assert.equal(githubRepoOf(remote), undefined, String(remote));
});

test("switching kind drops the old kind's untouched defaults and keeps what the person typed", () => {
  const github = switchTaskManagerKind(TaskManager.parse({ project_key: 'acme/app' }), 'github');
  assert.equal(github.cli, 'gh');
  assert.equal(github.project_key, 'acme/app');
  const edited = { ...github, list_tickets: 'gh issue list --label ready' };
  const jira = switchTaskManagerKind(edited, 'jira');
  assert.deepEqual(jira, {
    kind: 'jira',
    project_key: 'acme/app',
    list_tickets: 'gh issue list --label ready',
  });
  assert.deepEqual(switchTaskManagerKind(jira, 'github').list_tickets, 'gh issue list --label ready');
});
