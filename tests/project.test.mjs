import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261209000100_pos_v1_core.sql', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('project uses the intended frontend stack', () => {
  assert.equal(packageJson.dependencies.react.startsWith('^19'), true);
  assert.ok(packageJson.dependencies['@supabase/supabase-js']);
  assert.ok(packageJson.dependencies.idb);
});

test('migration is POS-independent from backoffice', () => {
  assert.equal(migration.toLowerCase().includes('backoffice.'), false);
  assert.match(migration, /create table if not exists public\.orders/);
  assert.match(migration, /unique \(terminal_id, client_order_id\)/);
  assert.match(migration, /unit_price_snapshot/);
});

test('migration includes tenant isolation and realtime setup', () => {
  assert.match(migration, /enable row level security/);
  assert.match(migration, /has_branch_role/);
  assert.match(migration, /supabase_realtime/);
});

test('repository contains no committed secret values', async () => {
  const envExample = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
  assert.match(envExample, /your-project\.supabase\.co/);
  assert.equal(/service_role|sb_secret|postgresql:\/\//i.test(envExample), false);
});

test('authenticated pilot wiring is present', async () => {
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const catalog = await readFile(new URL('../src/lib/catalogRepository.ts', import.meta.url), 'utf8');
  const serviceWorker = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(app, /signIn/);
  assert.match(app, /loadCatalog/);
  assert.match(catalog, /product_prices/);
  assert.match(serviceWorker, /addEventListener\('fetch'/);
});

test('dependency-free local preview exposes all three POS views', async () => {
  const preview = await readFile(new URL('../local-preview/index.html', import.meta.url), 'utf8');
  const server = await readFile(new URL('../local-preview/server.mjs', import.meta.url), 'utf8');
  assert.match(preview, /staff/);
  assert.match(preview, /view==='customer'/);
  assert.match(preview, /view==='backoffice'/);
  assert.match(preview, /เข้าสู่ระบบพนักงาน/);
  assert.match(preview, /จอลูกค้า/);
  assert.match(preview, /ระบบหลังบ้าน/);
  assert.doesNotMatch(preview, /<aside class="rail">/);
  assert.match(preview, /BroadcastChannel/);
  assert.match(server, /127\.0\.0\.1/);
});
