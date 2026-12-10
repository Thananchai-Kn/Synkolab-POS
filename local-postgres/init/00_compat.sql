-- Local PostgreSQL compatibility layer for the Supabase migrations.
-- This is development-only; Supabase Auth owns auth.users in Production.
create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create publication supabase_realtime for all tables;
