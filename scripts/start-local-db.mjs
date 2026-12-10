import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const compose = join(root, 'docker-compose.local.yml');
const check = spawnSync('docker', ['compose', '-f', compose, 'ps', '-q', 'postgres'], { cwd: root, encoding: 'utf8' });

if (check.status === 0) {
  const child = spawn('docker', ['compose', '-f', compose, 'up', '-d', '--build'], { cwd: root, stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 1));
} else {
  console.warn('Local PostgreSQL is not available. Starting SQLite fallback on the same API port.');
  console.warn('To use PostgreSQL, start Colima/Docker first, then run: npm run local:db:postgres');
  const child = spawn(process.execPath, [join(root, 'local-db', 'server.mjs')], { cwd: root, stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 1));
}
