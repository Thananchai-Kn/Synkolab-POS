# Synkolab POS v1.0

New independent POS project for SANIT Coffee & Bar. This project is linked to:

`https://github.com/Thananchai-Kn/Synkolab-POS`

Development branch:

`develop/v1.0-backend`

## Status

Hardened pilot foundation: React/Vite POS shell, shared Supabase schema/RLS/RPC, local PostgreSQL, offline queue, authenticated active-order Realtime draft, cash reconciliation, QR callback commit boundary, Supabase Auth login, catalog loading, PWA shell, new-shop onboarding, and tenant integrity are present. Production hardware, provider Edge Function/signature verification, pairing-code flow, self-service staff/branch administration, and disposable-project database tests remain pending.

## Project principles

- This project does not modify or depend on `synkolab-backoffice`.
- No secret keys or database passwords belong in Git.
- Production rollout requires a separate Supabase project, disposable test data, and hardware qualification.
- Thai and English fields are stored separately for menu-facing content.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/ROADMAP.md](docs/ROADMAP.md), and [docs/SETUP.md](docs/SETUP.md).
