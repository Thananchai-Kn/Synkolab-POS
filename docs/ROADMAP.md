# Synkolab POS v1.0 Roadmap

## Phase 0 — foundation (current)

- New React + TypeScript + Vite POS project.
- Supabase migration with multi-branch, multi-terminal, RBAC data model, RLS, Realtime publication, order idempotency, and price snapshots.
- Demo seed data with no credentials.
- IndexedDB offline order queue and retry path.
- Staff POS shell and customer-display preview mode.

## Phase 1 — authenticated pilot

- Supabase Auth login and first-user bootstrap.
- Manager screens for branches, terminals, staff roles, categories, products, prices, and modifiers.
- Real Supabase catalog reads replacing the demo catalog.
- Customer Display authenticated pairing by branch/terminal code.
- Automated database tests in a disposable Supabase project.

## Phase 2 — store operations

- Promotions and discounts with server-side calculation.
- Inventory transactions from recipes, voids, refunds, and stock adjustments.
- Payment provider callback verification for QR payments.
- Receipt templates and print adapter contract.
- PWA install, update strategy, and device recovery runbook.

## Phase 3 — hardware and production

- Android Kotlin wrapper and native ESC/POS bridge.
- 80 mm thermal printer and cash drawer qualification on target hardware.
- LAN/USB failure tests, duplicate-submit tests, restore tests, and shift-close reconciliation.
- Observability, backups, migration rollback plan, and staged branch rollout.

## Exit criteria for production pilot

- No duplicate order under repeated submit/retry tests.
- Every sale stores a price and modifier snapshot.
- Offline sale is recoverable after browser restart and reconnect.
- Cash/QR totals reconcile against the order ledger.
- RLS tests prove cross-branch reads/writes are denied.
- Printer and drawer pass on the actual Android tablet and 80 mm printer selected by the store.
