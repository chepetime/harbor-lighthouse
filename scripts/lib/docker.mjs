// Brings up the Docker engine the data services need, starting OrbStack or Docker Desktop on macOS.
import { spawnSync } from 'node:child_process';

export const dockerUp = () => spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;

export async function startDocker(say = console.log, { timeoutSeconds = 120 } = {}) {
  if (dockerUp()) return;
  if (process.platform !== 'darwin') throw new Error('Docker is not running. Start it, then run this again.');
  const app = ['OrbStack', 'Docker'].find((name) => spawnSync('open', ['-a', name]).status === 0);
  if (!app)
    throw new Error('Docker is not running, and neither OrbStack nor Docker Desktop could be opened.');
  say(`Starting ${app}…`);
  for (let i = 0; i < timeoutSeconds; i++) {
    if (dockerUp()) return;
    await new Promise((done) => setTimeout(done, 1000));
  }
  throw new Error(`${app} did not start within ${timeoutSeconds} s.`);
}
