import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const compose = join(root, 'docker-compose.local.yml');
const check = spawnSync('docker', ['compose', '-f', compose, 'ps', '-q', 'postgres'], { cwd: root, encoding: 'utf8' });

if (check.status === 0) {
  const child = spawn('docker', ['compose', '-f', compose, 'up', '-d', '--build'], { cwd: root, stdio: 'inherit' });
  child.on('exit', (code) => {
    if ((code ?? 1) !== 0) process.exit(code ?? 1);
    for (const migration of ['20261210000500_cash_reconciliation.sql', '20261210000600_cash_sale_trigger_hardening.sql', '20261210000700_roles_and_access_model.sql', '20261210000800_active_display_orders.sql', '20261210000900_qr_payment_webhook_core.sql', '20261210001000_tenant_onboarding_and_branch_rls.sql', '20261210001100_rls_write_hardening.sql', '20261210001200_tenant_catalog_integrity.sql']) {
      const result = spawnSync('docker', ['compose', '-f', compose, 'exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', 'synkolab_pos_local', '-v', 'ON_ERROR_STOP=1', '-f', `/migrations/${migration}`], { cwd: root, stdio: 'inherit' });
      if (result.status !== 0) process.exit(result.status ?? 1);
    }
    process.exit(0);
  });
} else {
  console.warn('Local PostgreSQL is not available. Starting SQLite fallback on the same API port.');
  console.warn('To use PostgreSQL, start Colima/Docker first, then run: npm run local:db:postgres');
  const child = spawn(process.execPath, [join(root, 'local-db', 'server.mjs')], { cwd: root, stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 1));
}
