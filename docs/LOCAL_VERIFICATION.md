# Local verification runbook

The local primary path is PostgreSQL in Docker. SQLite remains a fallback for
environments where Docker is unavailable; it is not the production data path.

## Read-only verification

From the project directory:

```bash
npm run local:db
npm run verify:local
```

The verifier checks the API health response and the catalog, modifiers,
inventory, operations summary, suppliers, purchases, expenses, and cash-session
read paths. It fails if the API is not PostgreSQL.

## Disposable cash workflow verification

Only run this against a disposable local database with no open cash session:

```bash
npm run verify:local -- --exercise-cash
```

This creates one session, checks the duplicate-open guard, records a withdrawal,
closes the session, and verifies zero difference. It writes local demo rows; it
does not call Supabase.

## What this does not prove

- Supabase Auth, RLS, Realtime, and migrations are not verified by the local API.
- QR provider callback signatures are not verified locally.
- Printer, cash drawer, Android wrapper, and LAN failure behavior require target
  hardware tests.
