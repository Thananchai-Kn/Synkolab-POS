# Synkolab POS v1.0 Roadmap

## Phase 0 — foundation (completed baseline)

- New React + TypeScript + Vite POS project.
- Supabase migration with multi-branch, multi-terminal, RBAC data model, RLS, Realtime publication, order idempotency, and price snapshots.
- Demo seed data with no credentials.
- IndexedDB offline order queue and retry path.
- Staff POS shell and customer-display preview mode.

## Phase 1 — authenticated pilot

- Supabase Auth login and first-user bootstrap.
- Manager screens for branches, terminals, staff roles, categories, products, prices, modifiers, suppliers, inventory, purchasing, finance, and reports.
- Real Supabase catalog reads replacing the demo catalog.
- Customer Display authenticated pairing by branch/terminal code.
- Automated database tests in a disposable Supabase project.

## Phase 2 — store operations

- Promotions and discounts with server-side calculation.
- Inventory transactions from recipes, voids, refunds, and stock adjustments.
- Payment provider callback verification for QR payments.
- Receipt templates and print adapter contract.
- PWA install, update strategy, and device recovery runbook.

## Phase 1 — Store Operations core (in progress)

- Shared POS database schema for suppliers, ingredients, branch stock, recipes, product costs, purchasing, expenses, cash sessions, and finance entries.
- Seed data for ingredients, recipes, and a demo supplier.
- Desktop Store Operations screens for dashboard, products, ingredients, purchases, inventory, expenses, and reports.
- Static validation for shared schema, price/cost snapshots, branch access, and duplicate-safe source references.
- Inventory workflow foundation: paid orders post recipe consumption and purchase receipts post stock receipts through idempotent database functions.
- Ingredient creation form with purchase/base-unit conversion and reorder thresholds.
- Customer Display menu flow: customer can select products, change quantity, choose dine-in/takeaway, and share the active order with Staff POS in the same browser profile.
- Authenticated active-order draft table and Supabase Realtime subscription for Staff POS and Customer Display on separate devices; local fallback remains same-browser.
- Modifier quick selection: product options load from the shared catalog, enforce min/max selection, and snapshot option names and price deltas into local PostgreSQL orders.
- Local runtime label now distinguishes the PostgreSQL primary path from the SQLite fallback.
- Cash session core: opening float, branch/terminal-scoped movements, duplicate-open guard, close reconciliation, and cash-sale ledger trigger.
- Local recheck tooling: `npm run verify:local` for read-only API checks and optional disposable cash workflow checks.
- PWA shell caching for the application shell while leaving API requests out of the cache.
- Reports screen now exports the displayed Profit & Loss summary as CSV.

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
