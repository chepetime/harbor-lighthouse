import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readMapping, validateFactoryTree } from './factory-spec.mjs';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const scratch = mkdtempSync(join(tmpdir(), 'factory-spec-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let trees = 0;
/** A copy of the repository's factory tree with factory.yaml edited by `change`. */
function tree(change = (text) => text) {
  const root = join(scratch, String(trees++));
  cpSync(join(repo, 'factory'), root, { recursive: true });
  const file = join(root, 'factory.yaml');
  writeFileSync(file, change(readFileSync(file, 'utf8')));
  return root;
}

const worker = (role) => `---\nworkerRole: ${role}\n---\nInstructions.\n`;

test("the repository's factory tree is valid", async () => {
  assert.deepEqual(await validateFactoryTree(join(repo, 'factory')), []);
});

test('a schema violation and an unknown key are reported with their path', async () => {
  const errors = await validateFactoryTree(
    tree((text) => text.replace("schemaVersion: '0.1'", "schemaVersion: '9'\ncolour: blue")),
  );
  assert.ok(errors.some((e) => e.startsWith('factory.yaml: /schemaVersion')));
  assert.ok(errors.some((e) => e.includes('additional properties')));
});

test('duplicate YAML keys are refused', async () => {
  const errors = await validateFactoryTree(tree((text) => `${text}name: Twice\n`));
  assert.ok(errors.some((e) => e.startsWith('factory.yaml:') && /unique|duplicate/i.test(e)));
});

test('workerDefaults must equal the AgentProfile defaults', async () => {
  const errors = await validateFactoryTree(
    tree((text) => text.replace('reasoningLevel: medium', 'reasoningLevel: high')),
  );
  assert.deepEqual(errors, [
    'factory.yaml: workerDefaults.harness.reasoningLevel must be medium, as in AgentProfile',
  ]);
});

test('repositories need codeForge when more than one forge is enabled', async () => {
  const errors = await validateFactoryTree(
    tree((text) => text.replace('codeForges: [github]', 'codeForges: [github, gitlab]')),
  );
  assert.deepEqual(errors, ['factory.yaml: chepetime/harbor-lighthouse must declare codeForge']);
});

test('a pending section that exists is refused', async () => {
  const root = tree();
  mkdirSync(join(root, 'skills'));
  assert.deepEqual(await validateFactoryTree(root), [
    'x-harbour.pending lists skills, which the tree now has; remove it from the list',
  ]);
});

test('once workers are not pending, exactly one foreman is required', async () => {
  const root = tree((text) => text.replace('pending: [workers, ', 'pending: ['));
  mkdirSync(join(root, 'workers/devin'), { recursive: true });
  writeFileSync(join(root, 'workers/devin/worker.md'), worker('custom'));
  assert.deepEqual(await validateFactoryTree(root), [
    'workers: exactly one worker must be the foreman, found 0',
  ]);
  mkdirSync(join(root, 'workers/mika'));
  writeFileSync(join(root, 'workers/mika/worker.md'), worker('foreman'));
  assert.deepEqual(await validateFactoryTree(root), []);
});

test('an unknown x-harbour value is refused', async () => {
  const errors = await validateFactoryTree(tree((text) => text.replace('pending: [', 'pending: [elves, ')));
  assert.ok(errors.some((e) => e.startsWith('factory.yaml: x-harbour/pending/0')));
});

test('symbolic links are not followed', async () => {
  const root = tree((text) => text.replace('runners, ', ''));
  mkdirSync(join(root, 'runners'));
  symlinkSync('/etc/hosts', join(root, 'runners/host.yaml'));
  assert.deepEqual(await validateFactoryTree(root), [
    'runners/host.yaml: symbolic links are not followed in a factory tree',
  ]);
});

test('frontmatter must be fenced, and line endings are normalized', () => {
  assert.throws(() => readMapping('workerRole: foreman\n', 'markdown'), /frontmatter/);
  assert.deepEqual(readMapping('---\r\nworkerRole: foreman\r\n---\r\nBody', 'markdown'), {
    workerRole: 'foreman',
  });
  assert.deepEqual(readMapping('---\n---\n', 'markdown'), {});
});
