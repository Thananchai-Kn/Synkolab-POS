# Setup: Synkolab POS v1.0

## 1. Install dependencies

```bash
npm install
```

## 2. Create a Supabase project

Create a new Supabase project dedicated to POS. Staff POS, Customer Display, and Store Operations use this same project. Do not point it at the old backoffice MySQL database and do not commit credentials.

Apply every migration and then the demo seed using the Supabase CLI or SQL editor:

```bash
supabase db push
```

The migration set is all files under:

`supabase/migrations/`

The seed is:

`supabase/seed/001_demo_data.sql`

## 3. Configure the browser client

```bash
cp .env.example .env.local
```

Set only the project URL and public anon key in `.env.local`. Never put a service-role key in Vite environment variables.

## 4. Bootstrap the first shop

1. Create the first user through Supabase Auth.
2. Sign in from the POS with `.env.local` configured.
3. The first authenticated user sees `FIRST STORE SETUP`; enter the organization, branch, and staff terminal details.
4. The POS creates the organization, first branch, staff terminal, paired Customer Display terminal, starter menu categories, expense categories, Owner profile, branch membership, and audit entry in one transaction.

Subsequent users must be created through Supabase Auth and assigned to a branch through a controlled administration workflow. Do not copy the SANIT seed IDs into a customer deployment. When the backend is configured, the app does not silently replace a failed catalog query with demo products.

## 5. Run

```bash
npm run dev
```

If npm dependencies are unavailable locally, use the dependency-free MAMP preview:

```bash
npm run local
```

Or open the served path directly when MAMP is running:

`http://localhost:8888/synkolab-pos-v1/local-preview/`

The preview provides three separate local URLs:

- `?view=staff` — Staff POS
- `?view=customer` — Customer menu and customization
- `?view=operations` — Store Operations (legacy alias: `?view=backoffice`)

For the React app without Supabase, start the local PostgreSQL stack first:

```bash
npm run local:db
```

Docker starts PostgreSQL, applies the same POS migrations and seed data, reapplies the idempotent operational migrations to an existing local volume, and starts the local API at `http://127.0.0.1:5174/api`. In another terminal, run `npm run dev`; when Supabase variables are absent, the React app uses this PostgreSQL API.

`npm run local:db` checks Docker automatically. If Colima/Docker is stopped, it starts the SQLite fallback at the same API port so local POS remains accessible. To require PostgreSQL and fail instead of falling back, use `npm run local:db:postgres` after starting Docker.

Database viewer: `http://127.0.0.1:8081` (Adminer). Use `postgres` as System, `postgres` as Server, `postgres` as Username, `postgres_local_dev` as Password, and `synkolab_pos_local` as Database.

The previous SQLite fallback remains available with `npm run local:sqlite`; it is for offline/demo use only.

The local PostgreSQL stack requires Docker Desktop. The frontend still requires Node.js 22.5 or newer.

Each URL shows a login screen when Supabase is configured. There is no shared sidebar; open the required URL directly. Without Supabase, the customer and staff views share the local demo order through `BroadcastChannel` with `localStorage` fallback. With Supabase Auth, the active draft is stored per organization/branch/terminal and synchronized through Realtime so separate devices can receive the same order. A production pairing-code flow for a customer tablet is still a release gate.

Customer Display preview:

`http://localhost:5173/?view=customer` (legacy alias: `?display=customer`)

## 6. Verification

```bash
npm test
npm run build
npm run verify:local
```

`npm run verify:local` checks the running PostgreSQL API. Add `-- --exercise-cash` only on a disposable local database to test open-session, duplicate guard, movement, and close reconciliation. Full database/RLS/Realtime tests require a disposable Supabase project and are intentionally not run against production.
