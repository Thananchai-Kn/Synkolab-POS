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
