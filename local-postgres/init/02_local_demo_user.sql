-- Development-only identity used by the local API adapter.
-- Production uses Supabase Auth and never runs this file.
insert into auth.users (id)
values ('00000000-0000-0000-0000-000000000901')
on conflict (id) do nothing;

insert into public.profiles (id, organization_id, display_name, locale)
values ('00000000-0000-0000-0000-000000000901', '00000000-0000-0000-0000-000000000001', 'Local Development User', 'th')
on conflict (id) do nothing;

insert into public.branch_members (branch_id, user_id, role)
values ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000901', 'owner')
on conflict (branch_id, user_id) do nothing;
