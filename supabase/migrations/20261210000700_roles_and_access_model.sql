-- Align branch roles with the store operating model while keeping the
-- original cashier/kitchen/viewer roles backward compatible.

alter table public.branch_members drop constraint if exists branch_members_role_check;
alter table public.branch_members
  add constraint branch_members_role_check
  check (role in ('owner', 'admin', 'manager', 'staff', 'accountant', 'cashier', 'kitchen', 'viewer'));

create or replace function public.has_branch_role(p_branch_id uuid, p_min_role text)
returns boolean language sql stable security definer set search_path = public as $$
  with ranks(role, rank) as (
    values
      ('viewer', 10), ('kitchen', 30), ('staff', 50), ('cashier', 50),
      ('accountant', 70), ('manager', 80), ('admin', 90), ('owner', 100)
  )
  select exists (
    select 1
    from public.branch_members bm
    join public.branches b on b.id = bm.branch_id
    join ranks actual on actual.role = bm.role
    join ranks required on required.role = p_min_role
    where bm.branch_id = p_branch_id
      and bm.user_id = auth.uid()
      and bm.active
      and b.active
      and actual.rank >= required.rank
  );
$$;

create or replace function public.has_organization_role(p_organization_id uuid, p_min_role text)
returns boolean language sql stable security definer set search_path = public as $$
  with ranks(role, rank) as (
    values
      ('viewer', 10), ('kitchen', 30), ('staff', 50), ('cashier', 50),
      ('accountant', 70), ('manager', 80), ('admin', 90), ('owner', 100)
  )
  select exists (
    select 1
    from public.branch_members bm
    join public.branches b on b.id = bm.branch_id
    join ranks actual on actual.role = bm.role
    join ranks required on required.role = p_min_role
    where b.organization_id = p_organization_id
      and bm.user_id = auth.uid()
      and bm.active
      and b.active
      and actual.rank >= required.rank
  );
$$;

