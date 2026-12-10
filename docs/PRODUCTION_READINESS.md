# Production readiness gates

This document is the handoff gate for Synkolab POS v1. It separates checks that
can be proven in this repository from checks that require a real Supabase
project or store hardware.

## Verified in repository

- React, TypeScript, Vite, IndexedDB queue, PWA shell, and local PostgreSQL path
  compile and pass automated project checks.
- Orders use terminal/client idempotency and keep price and modifier snapshots.
- New shops can bootstrap their own organization, branch, staff terminal, customer-display terminal, starter categories, Owner profile, and audit entry after Auth login.
- Tenant-integrity triggers reject cross-organization category, product-price, supplier, purchase-order, and branch-member links, including writes reached through security-definer RPCs.
- Supabase mode starts with an empty catalog state and never masks a tenant/backend failure with SANIT demo products.
- Paid orders and purchase receipts use idempotent inventory movement keys.
- Cash sessions have one-open-session-per-terminal protection, movement ledger,
  duplicate-safe POS cash movement trigger, and close reconciliation.
- Local verification can be repeated with `npm run verify:local`.

## Required before production pilot

1. Apply all migrations, including `20261210001200_tenant_catalog_integrity.sql`,
   to a disposable Supabase project and run authenticated cross-branch RLS tests
   with Owner, Manager, Cashier, Accountant, Staff, and Viewer users.
2. Verify Supabase Realtime on two devices for orders, payment status, and the
   customer display pairing flow. The authenticated active-order draft path is
   implemented; a dedicated pairing-code flow and disposable-project evidence
   are still required.
3. Implement and verify a real QR payment provider callback with signature
   validation and replay protection. A pending QR order must not become paid
   from a client-side button.
4. Qualify the selected Android tablet, 80 mm ESC/POS printer, LAN path, and
   RJ11/RJ12 cash drawer through the native print bridge.
5. Verify backup, restore, migration rollback, monitoring, and staged branch
   rollout procedures using a disposable production-like project.
6. Complete report exports, void/refund workflows, promotions, staff/branch
   administration, and the remaining checklist screens.

## Release rule

Do not point the production frontend at Supabase until every item in the second
section has recorded evidence. A green local build is not a production sign-off.
