# Synkolab POS v1.0 Architecture

## Scope

This is the Synkolab POS project for SANIT Coffee & Bar. Staff POS, Customer Display, and Store Operations are modules of the same product and use the same Supabase/PostgreSQL database. The existing `synkolab-backoffice` repository is not imported or modified; this repository owns the Store Operations module for POS operations.

The GitHub repository currently exposes a single `index.html` baseline. The new project keeps the existing POS product direction as the reference and introduces a maintainable React/TypeScript structure around it. A full feature-by-feature merge of the old single-file implementation still requires a successful checkout of the source in an environment with GitHub network access.

## Target architecture

```text
Staff POS (React + Vite + PWA) ─┐
Customer Display (tablet) ─────┼─ Supabase Auth / Postgres / Realtime / Storage
Store Operations (desktop) ────┘
                               └─ Android Kotlin print bridge (future)

IndexedDB offline queue ── sync by client_order_id ── create_order RPC
```

### Data boundaries

| Area | Owner in POS v1.0 |
|---|---|
| Organization, branch, terminal, staff role | Supabase POS database |
| Product, category, modifier, price | Supabase POS database |
| Order, item, modifier snapshot, payment | Supabase POS database |
| Inventory item, recipe, movement, purchase, supplier | Supabase POS database |
| Sales, payments, expenses, cash reconciliation, reports | Supabase POS database |
| Offline queue | IndexedDB on each terminal |
| Receipt/thermal printer | Browser bridge now; Android bridge later |
| Store Operations screens and finance | This POS project, same database |

## ER diagram

```mermaid
erDiagram
  organizations ||--o{ branches : owns
  organizations ||--o{ profiles : contains
  branches ||--o{ branch_members : grants
  profiles ||--o{ branch_members : works_at
  branches ||--o{ terminals : has
  organizations ||--o{ products : owns
  categories ||--o{ products : groups
  products ||--o{ product_prices : priced_at
  branches ||--o{ product_prices : sells
  products ||--o{ product_modifier_groups : allows
  modifier_groups ||--o{ product_modifier_groups : attaches
  modifier_groups ||--o{ modifiers : contains
  branches ||--o{ orders : receives
  terminals ||--o{ orders : creates
  orders ||--o{ order_items : contains
  order_items ||--o{ order_item_modifiers : selects
  orders ||--o{ payments : settles
  products ||--o{ recipes : consumes
  inventory_items ||--o{ recipes : supplies
  organizations ||--o{ suppliers : owns
  branches ||--o{ purchase_orders : places
  suppliers ||--o{ purchase_orders : receives
  purchase_orders ||--o{ purchase_order_items : contains
  purchase_orders ||--o{ purchase_receipts : receives
  organizations ||--o{ expense_categories : defines
  branches ||--o{ expenses : records
  branches ||--o{ cash_sessions : closes
  orders ||--o{ inventory_movements : causes
```

## Consistency decisions

1. `client_order_id` is generated on the terminal and has a unique constraint per terminal. Retrying an offline order returns the existing order instead of creating a second sale.
2. `create_order` is a server-side RPC. It re-reads the active branch price and writes product name, SKU, base price, modifier price, and line total snapshots into the order.
3. The client writes to IndexedDB when offline or when Supabase temporarily fails. The same payload is retried when online.
4. RLS is enabled for every application table. Branch access is determined from `branch_members`, not from hidden UI controls.
5. Realtime is enabled for order, payment, terminal, inventory, purchase, and expense tables. Customer Display and Store Operations subscribe to the same organization/branch after authentication is added.

## Multi-shop readiness

- Every user is attached to one organization profile and one or more active branch memberships.
- The first authenticated user can bootstrap a new organization without seed data; each new shop receives a staff terminal and paired Customer Display terminal.
- Branch discovery is membership-scoped. Product/category, price, supplier, purchase, inventory, expense, cash, order, and audit access is protected by organization/branch RLS and tenant-integrity triggers.
- Local PostgreSQL and Supabase apply the same ordered migration set. SANIT seed data is development-only and is not used as a production fallback.

## Current limitations

- The migration and UI are an alpha foundation, not production certification.
- Store Operations is implemented as a POS module, but the remaining employee/branch administration screens are still required for a self-service commercial release.
- Product cards currently use neutral placeholders until image storage and real catalog content are approved.
- QR payment is represented as a pending payment method; provider verification/webhook is not connected.
- Thermal ESC/POS, cash drawer, LAN discovery, and Android print bridge are future adapters.
- Seed data creates demo organization data but never creates a user or secret.
