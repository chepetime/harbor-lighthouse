#!/usr/bin/env node
// Runs only data services in Docker; applications stay on the host.
// Usage: node scripts/data.mjs up|down|status|migrate|test [--verbose]
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { dataRoot } from '../packages/adapters-fs/src/index.ts';
import { DataStorage } from '../packages/adapters-data/src/index.ts';
import { DATA_ENV, LEGACY_DATA_ENV, dataEnvPath, ensureDataEnv, storageConfig } from './data-env.mjs';
import { startDocker } from './lib/docker.mjs';
import { main } from './lib/script-run.mjs';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const envFile = dataEnvPath(repo);
const action = process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? 'status';
const ACTIONS = ['up', 'down', 'status', 'migrate', 'test'];
const composeArgs = (...args) => [
  'compose',
  '--env-file',
  envFile,
  '-f',
  join(repo, 'compose.yaml'),
  ...args,
];

await main(`data-${action}`, async (r) => {
  if (!ACTIONS.includes(action)) throw new Error(`Usage: node scripts/data.mjs ${ACTIONS.join('|')}`);
  const { env, source } = ensureDataEnv({ repo, root: dataRoot(), generate: action === 'up' });
  if (source === 'legacy') r.info(`Renamed ${LEGACY_DATA_ENV} to ${DATA_ENV}.`);
  if (source === 'storage')
    r.info(`Rebuilt ${DATA_ENV} from the credentials in ${join(dataRoot(), 'storage.json')}.`);
  const config = storageConfig(env);
  const compose = (...args) => r.run(`docker compose ${args.join(' ')}`, 'docker', composeArgs(...args));

  if (action === 'up') {
    await startDocker(r.info);
    compose('up', '-d', '--wait', '--wait-timeout', '120');
    const storage = new DataStorage(dataRoot(), config);
    try {
      let last;
      for (let i = 0; i < 60; i++) {
        try {
          await storage.check();
          last = undefined;
          break;
        } catch (error) {
          last = error;
          await new Promise((done) => setTimeout(done, 500));
        }
      }
      if (last) throw last;
      r.result('data: Postgres and S3 are ready.');
    } finally {
      await storage.close();
    }
  } else if (action === 'down') {
    compose('down');
    r.result('data: stopped; volumes kept.');
  } else if (action === 'status') {
    // The table is the answer, so it is printed in every mode.
    const ps = spawnSync('docker', composeArgs('ps', '--format', 'table {{.Service}}\t{{.Status}}'), {
      encoding: 'utf8',
    });
    if (ps.status !== 0)
      throw new Error(`docker compose ps failed: ${(ps.stderr || ps.stdout).trim().split('\n').at(-1)}`);
    r.result(ps.stdout.trimEnd() || 'data: no services running.');
  } else if (action === 'migrate') {
    const { migrateFiles } = await import('../packages/adapters-data/src/migrate.ts');
    r.result(JSON.stringify(await migrateFiles(dataRoot(), config)));
  } else {
    r.run(
      'storage tests',
      process.execPath,
      ['--test', '--test-reporter=spec', join(repo, 'packages/adapters-data/test/storage.test.ts')],
      { env: { ...process.env, FACTORY_TEST_STORAGE: JSON.stringify(config) } },
    );
    r.result('data: storage tests passed.');
  }
});
