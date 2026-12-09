# Synkolab POS v1.0

New independent POS project for SANIT Coffee & Bar. This project is linked to:

`https://github.com/Thananchai-Kn/Synkolab-POS`

Development branch:

`develop/v1.0-backend`

## Status

Alpha foundation: React/Vite POS shell, Supabase schema/RLS/RPC, seed data, offline queue, customer-display preview, Supabase Auth login, database catalog loading, and PWA shell are present. Production hardware, payment provider, and full database test execution remain pending.

## Project principles

- This project does not modify or depend on `synkolab-backoffice`.
- No secret keys or database passwords belong in Git.
- Production rollout requires a separate Supabase project, disposable test data, and hardware qualification.
- Thai and English fields are stored separately for menu-facing content.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/ROADMAP.md](docs/ROADMAP.md), and [docs/SETUP.md](docs/SETUP.md).
