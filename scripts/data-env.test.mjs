import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { DATA_ENV, LEGACY_DATA_ENV, ensureDataEnv, envFromStorage, storageConfig } from './data-env.mjs';

const RECORDED = {
  POSTGRES_PASSWORD: 'pg-secret',
  S3_ACCESS_KEY: 'access',
  S3_SECRET_KEY: 's3-secret',
  POSTGRES_PORT: '15432',
  S3_PORT: '18333',
};

function dirs({ storage } = {}) {
  const repo = mkdtempSync(join(tmpdir(), 'data-env-repo-'));
  const root = mkdtempSync(join(tmpdir(), 'data-env-root-'));
  if (storage) writeFileSync(join(root, 'storage.json'), JSON.stringify(storage));
  return { repo, root };
}
const envFile = (repo, name = DATA_ENV) => ({ ...parseEnv(readFileSync(join(repo, name), 'utf8')) });
const writeEnv = (repo, env, name = DATA_ENV) =>
  writeFileSync(
    join(repo, name),
    Object.entries(env)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n'),
  );

test('storageConfig and envFromStorage round-trip', () => {
  assert.deepEqual(envFromStorage(storageConfig(RECORDED)), RECORDED);
  assert.equal(envFromStorage({ kind: 'files' }), undefined);
});

test('rebuilds a missing env file from storage.json, even without generate', () => {
  const { repo, root } = dirs({ storage: storageConfig(RECORDED) });
  const result = ensureDataEnv({ repo, root, generate: false });
  assert.equal(result.source, 'storage');
  assert.deepEqual(envFile(repo), RECORDED);
  assert.equal(statSync(join(repo, DATA_ENV)).mode & 0o777, 0o600);
});

test('generates fresh credentials only on a fresh installation with generate', () => {
  const { repo, root } = dirs();
  assert.throws(() => ensureDataEnv({ repo, root, generate: false }), /pnpm data:up/);
  assert.equal(existsSync(join(repo, DATA_ENV)), false);
  const result = ensureDataEnv({ repo, root, generate: true });
  assert.equal(result.source, 'generated');
  assert.equal(envFile(repo).POSTGRES_PASSWORD.length, 48);
});

test('renames the legacy file name', () => {
  const { repo, root } = dirs({ storage: storageConfig(RECORDED) });
  writeEnv(repo, RECORDED, LEGACY_DATA_ENV);
  const result = ensureDataEnv({ repo, root, generate: true });
  assert.equal(result.source, 'legacy');
  assert.equal(existsSync(join(repo, LEGACY_DATA_ENV)), false);
  assert.deepEqual(envFile(repo), RECORDED);
});

test('refuses an env file that contradicts storage.json and names the keys', () => {
  const { repo, root } = dirs({ storage: storageConfig(RECORDED) });
  writeEnv(repo, { ...RECORDED, POSTGRES_PASSWORD: 'other', S3_PORT: '9000' });
  assert.throws(
    () => ensureDataEnv({ repo, root, generate: true }),
    (error) => /POSTGRES_PASSWORD, S3_PORT/.test(error.message) && !error.message.includes('pg-secret'),
  );
});

test('keeps an existing env file that matches', () => {
  const { repo, root } = dirs({ storage: storageConfig(RECORDED) });
  writeEnv(repo, RECORDED);
  assert.equal(ensureDataEnv({ repo, root, generate: true }).source, 'file');
});
