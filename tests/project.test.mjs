import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261209000100_pos_v1_core.sql', import.meta.url), 'utf8');
const storeOperationsMigration = await readFile(new URL('../supabase/migrations/20261210000200_store_operations_core.sql', import.meta.url), 'utf8');
const seed = await readFile(new URL('../supabase/seed/001_demo_data.sql', import.meta.url), 'utf8');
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
  assert.match(migration, /invalid_modifier_selection/);
  assert.match(migration, /v_distinct_count/);
  assert.match(migration, /not in \('cash', 'qr'\)/);
  assert.match(migration, /qr_requires_provider_confirmation/);
});

test('migration includes tenant isolation and realtime setup', () => {
  assert.match(migration, /enable row level security/);
  assert.match(migration, /has_branch_role/);
  assert.match(migration, /supabase_realtime/);
});

test('Store Operations schema covers stock, purchasing, costing and finance in the same POS database', () => {
  for (const table of ['suppliers', 'branch_inventory', 'inventory_lots', 'product_costs', 'recipe_versions', 'purchase_orders', 'purchase_receipts', 'expense_categories', 'expenses', 'financial_entries', 'cash_sessions']) {
    assert.match(storeOperationsMigration, new RegExp(`create table if not exists public\\.${table}`));
  }
  assert.match(storeOperationsMigration, /unit_cost_snapshot/);
  assert.match(storeOperationsMigration, /cost_total_snapshot/);
  assert.match(storeOperationsMigration, /enable row level security/);
  assert.match(storeOperationsMigration, /v_inventory_status/);
  assert.match(storeOperationsMigration, /v_profit_loss_daily/);
  assert.match(seed, /SANIT Coffee Supply/);
  assert.match(seed, /เมล็ดกาแฟคั่วกลาง/);
  assert.match(seed, /expense_categories/);
});

test('cash session reconciliation is transactional and duplicate-safe', async () => {
  const cash = await readFile(new URL('../supabase/migrations/20261210000500_cash_reconciliation.sql', import.meta.url), 'utf8');
  const cashHardening = await readFile(new URL('../supabase/migrations/20261210000600_cash_sale_trigger_hardening.sql', import.meta.url), 'utf8');
  const init = await readFile(new URL('../local-postgres/init/01_apply_migrations.sql', import.meta.url), 'utf8');
  for (const fn of ['open_cash_session', 'record_cash_movement', 'close_cash_session', 'record_confirmed_cash_payment']) assert.match(cash, new RegExp(`function public\\.${fn}`));
  assert.match(cash, /cash_sessions_one_open_per_terminal/);
  assert.match(cash, /payments_record_confirmed_cash/);
  assert.match(cash, /reference_id = new.id/);
  assert.match(cash, /movements only avoids counting the opening cash twice/);
  assert.match(init, /20261210000500_cash_reconciliation\.sql/);
  assert.match(cashHardening, /cash_sale_reference_unique/);
  assert.match(cashHardening, /record_paid_order_cash/);
  assert.match(cashHardening, /on conflict \(cash_session_id, reference_id\)/);
  assert.match(init, /20261210000600_cash_sale_trigger_hardening\.sql/);
  assert.match(init, /001_demo_data\.sql/);
});

test('role model covers owner, admin, manager, staff, accountant and legacy roles', async () => {
  const roles = await readFile(new URL('../supabase/migrations/20261210000700_roles_and_access_model.sql', import.meta.url), 'utf8');
  const init = await readFile(new URL('../local-postgres/init/01_apply_migrations.sql', import.meta.url), 'utf8');
  for (const role of ['owner', 'admin', 'manager', 'staff', 'accountant', 'cashier', 'kitchen', 'viewer']) assert.match(roles, new RegExp(`'${role}'`));
  assert.match(roles, /create or replace function public\.has_branch_role/);
  assert.match(roles, /create or replace function public\.has_organization_role/);
  assert.match(init, /20261210000700_roles_and_access_model\.sql/);
});

test('QR payment callback has a server-side idempotent commit boundary', async () => {
  const qr = await readFile(new URL('../supabase/migrations/20261210000900_qr_payment_webhook_core.sql', import.meta.url), 'utf8');
  const init = await readFile(new URL('../local-postgres/init/01_apply_migrations.sql', import.meta.url), 'utf8');
  assert.match(qr, /payment_webhook_events/);
  assert.match(qr, /payments_provider_reference_unique/);
  assert.match(qr, /on conflict \(provider, provider_event_id\) do nothing/);
  assert.match(qr, /grant execute on function public\.confirm_qr_payment.*service_role/s);
  assert.match(qr, /set status = 'paid'/);
  assert.match(init, /20261210000900_qr_payment_webhook_core\.sql/);
});

test('tenant onboarding and branch-scoped discovery are wired for new shops', async () => {
  const tenantMigration = await readFile(new URL('../supabase/migrations/20261210001000_tenant_onboarding_and_branch_rls.sql', import.meta.url), 'utf8');
  const context = await readFile(new URL('../src/lib/tenantContext.ts', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(tenantMigration, /bootstrap_organization/);
  assert.match(tenantMigration, /organization_already_bootstrapped/);
  assert.match(tenantMigration, /branches_access/);
  assert.match(tenantMigration, /expense_categories/);
  assert.match(context, /loadTenantContext/);
  assert.match(context, /branch_members/);
  assert.match(app, /FIRST STORE SETUP/);
  assert.match(app, /isBackendConfigured \? \[\] : demoProducts/);
  assert.match(app, /params\.get\('view'\) === 'customer'/);
  assert.match(app, /ไม่มีสินค้าในสาขานี้/);
  assert.doesNotMatch(app, /โหลดเมนูจาก Supabase ไม่สำเร็จ ใช้เมนูสำรองชั่วคราว/);
});

test('tenant and ledger writes are hardened against direct table mutation', async () => {
  const hardening = await readFile(new URL('../supabase/migrations/20261210001100_rls_write_hardening.sql', import.meta.url), 'utf8');
  const integrity = await readFile(new URL('../supabase/migrations/20261210001200_tenant_catalog_integrity.sql', import.meta.url), 'utf8');
  const init = await readFile(new URL('../local-postgres/init/01_apply_migrations.sql', import.meta.url), 'utf8');
  assert.match(hardening, /organization_id_immutable/);
  assert.match(hardening, /drop policy if exists orders_manager_update/);
  assert.match(hardening, /drop policy if exists payments_manager_update/);
  assert.match(init, /20261210001100_rls_write_hardening\.sql/);
  assert.match(integrity, /products_validate_tenant_links/);
  assert.match(integrity, /product_prices_validate_tenant_links/);
  assert.match(integrity, /purchase_orders_validate_tenant_links/);
  assert.match(integrity, /Customer Display 01/);
  assert.match(init, /20261210001200_tenant_catalog_integrity\.sql/);
});

test('inventory workflows post paid sales and receipts idempotently', async () => {
  const workflow = await readFile(new URL('../supabase/migrations/20261210000300_inventory_workflows.sql', import.meta.url), 'utf8');
  const seed = await readFile(new URL('../supabase/seed/001_demo_data.sql', import.meta.url), 'utf8');
  assert.match(workflow, /post_paid_order_inventory/);
  assert.match(workflow, /receive_purchase_receipt/);
  assert.match(workflow, /create_purchase_order/);
  assert.match(workflow, /create_purchase_receipt/);
  assert.match(workflow, /approve_purchase_order/);
  assert.match(workflow, /purchase_receipt_quantity_exceeds_order/);
  assert.match(workflow, /orders_post_paid_inventory/);
  assert.match(workflow, /on conflict \(idempotency_key\) do nothing/);
  assert.match(workflow, /cost_total_snapshot/);
  assert.match(workflow, /inventory_movements/);
  assert.match(seed, /recipe_versions/);
  assert.match(seed, /00000000-0000-0000-0000-000000008001/);
});

test('catalog, supplier, recipe, and stock administration RPCs are present', async () => {
  const adminMigration = await readFile(new URL('../supabase/migrations/20261210000400_catalog_recipe_stock_admin.sql', import.meta.url), 'utf8');
  assert.match(adminMigration, /create_supplier/);
  assert.match(adminMigration, /create_product_with_price/);
  assert.match(adminMigration, /save_recipe_version/);
  assert.match(adminMigration, /adjust_branch_inventory/);
  assert.match(adminMigration, /audit_logs/);
  assert.match(adminMigration, /idempotency_key/);
});

test('local SQLite development database is wired without committed data files', async () => {
  const localServer = await readFile(new URL('../local-db/server.mjs', import.meta.url), 'utf8');
  const localAdmin = await readFile(new URL('../local-db/admin.html', import.meta.url), 'utf8');
  const localApi = await readFile(new URL('../src/lib/localApi.ts', import.meta.url), 'utf8');
  const packageJson = await readFile(new URL('../package.json', import.meta.url), 'utf8');
  const gitignore = await readFile(new URL('../.gitignore', import.meta.url), 'utf8');
  assert.match(localServer, /DatabaseSync/);
  assert.match(localServer, /CREATE TABLE IF NOT EXISTS/);
  assert.match(localServer, /postPaidOrder/);
  assert.match(localServer, /\/api\/admin\/tables/);
  assert.match(localAdmin, /Export CSV/);
  assert.match(localAdmin, /read-only admin view/i);
  assert.match(localApi, /127\.0\.0\.1:5174\/api/);
  assert.match(packageJson, /local:db/);
  assert.match(gitignore, /local-db\/data/);
});

test('local PostgreSQL stack matches the Supabase migration path', async () => {
  const compose = await readFile(new URL('../docker-compose.local.yml', import.meta.url), 'utf8');
  const init = await readFile(new URL('../local-postgres/init/01_apply_migrations.sql', import.meta.url), 'utf8');
  const apiPackage = await readFile(new URL('../local-postgres/package.json', import.meta.url), 'utf8');
  assert.match(compose, /postgres:16/);
  assert.match(compose, /adminer:4/);
  assert.match(compose, /wal_level=logical/);
  assert.match(init, /20261209000100_pos_v1_core\.sql/);
  assert.match(init, /20261210000400_catalog_recipe_stock_admin\.sql/);
  assert.match(apiPackage, /"pg"/);
});

test('local database start command has a safe SQLite fallback when Docker is stopped', async () => {
  const starter = await readFile(new URL('../scripts/start-local-db.mjs', import.meta.url), 'utf8');
  const packageJson = await readFile(new URL('../package.json', import.meta.url), 'utf8');
  assert.match(starter, /local-db/);
  assert.match(starter, /server\.mjs/);
  assert.match(starter, /local:db:postgres/);
  assert.match(packageJson, /"local:db": "node scripts\/start-local-db\.mjs"/);
});

test('local verification and PWA shell are present', async () => {
  const verifier = await readFile(new URL('../scripts/verify-local-api.mjs', import.meta.url), 'utf8');
  const serviceWorker = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(verifier, /--exercise-cash/);
  assert.match(verifier, /expectedCash/);
  assert.match(serviceWorker, /caches\.open/);
  assert.match(serviceWorker, /startsWith\('\/api\/'\)/);
  assert.ok(packageJson.scripts['verify:local']);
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

test('Store Operations UI and repository are wired into the POS app', async () => {
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const operations = await readFile(new URL('../src/features/storeOperations/StoreOperations.tsx', import.meta.url), 'utf8');
  const repository = await readFile(new URL('../src/features/storeOperations/storeOperationsRepository.ts', import.meta.url), 'utf8');
  assert.match(app, /StoreOperations/);
  assert.match(app, /get\('view'\) === 'operations'/);
  for (const label of ['วัตถุดิบ', 'Supplier', 'สินค้า', 'Recipe', 'จัดซื้อ', 'สต็อก', 'รายรับรายจ่าย', 'รายงาน']) assert.match(operations, new RegExp(label));
  assert.match(repository, /loadOperationsSummary/);
  assert.match(repository, /createExpense/);
  assert.match(repository, /createInventoryItem/);
  assert.match(repository, /receivePurchaseReceipt/);
  assert.match(repository, /createPurchaseOrder/);
  assert.match(repository, /createPurchaseReceipt/);
  assert.match(repository, /approvePurchaseOrder/);
  assert.match(repository, /loadPurchaseOrderItems/);
  assert.match(repository, /createSupplier/);
  assert.match(repository, /createProduct/);
  assert.match(repository, /saveRecipeVersion/);
  assert.match(repository, /adjustInventory/);
  assert.match(repository, /v_inventory_status/);
  assert.match(operations, /download = `synkolab-pnl-/);
  assert.match(operations, /closeCashSession/);
});

test('customer display shares the live order with staff tabs', async () => {
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const sharedOrder = await readFile(new URL('../src/features/orders/sharedOrder.ts', import.meta.url), 'utf8');
  assert.match(app, /เลือกสิ่งที่ใช่สำหรับวันนี้/);
  assert.match(app, /ดูเมนูทั้งหมด/);
  assert.match(app, /กดที่เมนูเพื่อเพิ่มลงในรายการ/);
  assert.match(app, /useSharedOrder/);
  assert.match(app, /syncPendingOrders\(\)/);
  assert.match(sharedOrder, /BroadcastChannel/);
  assert.match(sharedOrder, /localStorage/);
  assert.match(sharedOrder, /synkolab-pos-shared-order-v1/);
  const remoteOrder = await readFile(new URL('../src/features/orders/remoteOrder.ts', import.meta.url), 'utf8');
  const remoteMigration = await readFile(new URL('../supabase/migrations/20261210000800_active_display_orders.sql', import.meta.url), 'utf8');
  assert.match(remoteOrder, /postgres_changes/);
  assert.match(remoteOrder, /save_active_order/);
  assert.match(remoteMigration, /active_order_drafts/);
  assert.match(remoteMigration, /supabase_realtime/);
});

test('modifier catalog and price snapshots are wired through local PostgreSQL', async () => {
  const types = await readFile(new URL('../src/types/pos.ts', import.meta.url), 'utf8');
  const catalog = await readFile(new URL('../src/lib/catalogRepository.ts', import.meta.url), 'utf8');
  const api = await readFile(new URL('../local-postgres/server.mjs', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(types, /ModifierGroup/);
  assert.match(catalog, /\/modifiers\?branch_id/);
  assert.match(api, /\/api\/modifiers/);
  assert.match(api, /order_item_modifiers/);
  assert.match(api, /modifier_total_snapshot/);
  assert.match(api, /qr_requires_provider_confirmation/);
  assert.match(app, /ModifierPicker/);
  assert.match(api, /modifier_not_available/);
});

test('dependency-free local preview exposes all three POS views', async () => {
  const preview = await readFile(new URL('../local-preview/index.html', import.meta.url), 'utf8');
  const server = await readFile(new URL('../local-preview/server.mjs', import.meta.url), 'utf8');
  assert.match(preview, /staff/);
  assert.match(preview, /view==='customer'/);
  assert.match(preview, /view==='backoffice'/);
  assert.match(preview, /operationsPreview/);
  assert.match(preview, /ระบบจัดการร้าน/);
  assert.match(preview, /STORE OPERATIONS/);
  assert.match(preview, /เข้าสู่ระบบพนักงาน/);
  assert.match(preview, /จอลูกค้า/);
  assert.doesNotMatch(preview, /<aside class="rail">/);
  assert.match(preview, /BroadcastChannel/);
  assert.match(server, /127\.0\.0\.1/);
});
