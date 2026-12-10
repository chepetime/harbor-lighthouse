// The Compose credentials file for the shared data services, and how a checkout gets one.
// The Compose project name is fixed, so every checkout drives the same containers and volumes.
// Postgres keeps the password it was first initialised with, so a checkout must reuse the
// credentials already recorded in storage.json rather than invent new ones.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

export const DATA_ENV = '.harbor-data.env';
export const LEGACY_DATA_ENV = '.factory-data.env';
const KEYS = ['POSTGRES_PASSWORD', 'S3_ACCESS_KEY', 'S3_SECRET_KEY', 'POSTGRES_PORT', 'S3_PORT'];

export const dataEnvPath = (repo) => join(repo, DATA_ENV);

/** The storage.json shape the backend reads, built from Compose credentials. */
export function storageConfig(env) {
  return {
    kind: 'postgres-s3',
    databaseUrl: `postgresql://factory:${env.POSTGRES_PASSWORD}@127.0.0.1:${env.POSTGRES_PORT}/factory`,
    endpoint: `http://127.0.0.1:${env.S3_PORT}`,
    bucket: 'factory-artifacts',
    accessKeyId: env.S3_ACCESS_KEY,
    secretAccessKey: env.S3_SECRET_KEY,
  };
}

/** Compose credentials recovered from a storage.json, or undefined when it is not Postgres + S3. */
export function envFromStorage(storage) {
  if (storage?.kind !== 'postgres-s3') return undefined;
  const db = new URL(storage.databaseUrl);
  const s3 = new URL(storage.endpoint);
  return {
    POSTGRES_PASSWORD: decodeURIComponent(db.password),
    S3_ACCESS_KEY: storage.accessKeyId,
    S3_SECRET_KEY: storage.secretAccessKey,
    POSTGRES_PORT: db.port || '5432',
    S3_PORT: s3.port || (s3.protocol === 'https:' ? '443' : '80'),
  };
}

/** Names of the credentials on which the env file and storage.json disagree. */
export function mismatchedKeys(env, storage) {
  const recorded = envFromStorage(storage);
  if (!recorded) return [];
  return KEYS.filter((key) => String(env[key]) !== String(recorded[key]));
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

function write(path, env) {
  writeFileSync(path, KEYS.map((key) => `${key}=${env[key]}`).join('\n') + '\n', { flag: 'wx', mode: 0o600 });
}

/**
 * The checkout's Compose credentials, writing the file when it is missing. Rebuilding from
 * storage.json is always safe; fresh credentials are made only when `generate` is set.
 * Returns `{ env, source }`, where source says where they came from: `file`, `legacy` (renamed from
 * the old file name), `storage` (rebuilt from storage.json) or `generated` (a fresh installation).
 * Throws when there is nothing to read and `generate` is not set, or when the file contradicts
 * storage.json, because Compose would then recreate the shared containers with the wrong password.
 */
export function ensureDataEnv({ repo, root, generate }) {
  const path = dataEnvPath(repo);
  const legacy = join(repo, LEGACY_DATA_ENV);
  const storagePath = join(root, 'storage.json');
  const storage = readJson(storagePath);
  let source = 'file';
  if (!existsSync(path) && existsSync(legacy)) {
    renameSync(legacy, path);
    source = 'legacy';
  }
  if (existsSync(path)) {
    const env = parseEnv(readFileSync(path, 'utf8'));
    const wrong = mismatchedKeys(env, storage);
    if (wrong.length > 0)
      throw new Error(
        `${path} disagrees with ${storagePath} on ${wrong.join(', ')}. ` +
          `storage.json holds the credentials the data services were created with: ` +
          `move ${DATA_ENV} aside and run pnpm data:up to rebuild it from storage.json.`,
      );
    return { env, source };
  }
  const recorded = envFromStorage(storage);
  if (recorded) {
    write(path, recorded);
    return { env: recorded, source: 'storage' };
  }
  if (!generate) throw new Error(`${path} does not exist. Run pnpm data:up first.`);
  const env = {
    POSTGRES_PASSWORD: randomBytes(24).toString('hex'),
    S3_ACCESS_KEY: randomBytes(12).toString('hex'),
    S3_SECRET_KEY: randomBytes(24).toString('hex'),
    POSTGRES_PORT: '15432',
    S3_PORT: '18333',
  };
  write(path, env);
  return { env, source: 'generated' };
}
