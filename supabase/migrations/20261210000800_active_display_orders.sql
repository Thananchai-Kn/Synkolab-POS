-- Shared active cart for a staff terminal and its customer display.
-- It is a draft only; checkout still re-prices products in create_order.

create table if not exists public.active_order_drafts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  terminal_id uuid not null references public.terminals(id) on delete cascade,
  service_type text not null default 'dine_in' check (service_type in ('dine_in', 'takeaway')),
  cart jsonb not null default '[]'::jsonb check (jsonb_typeof(cart) = 'array'),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, terminal_id)
);

alter table public.active_order_drafts enable row level security;

drop policy if exists active_order_drafts_access on public.active_order_drafts;
create policy active_order_drafts_access on public.active_order_drafts
  for select using (public.has_branch_role(branch_id, 'viewer'));
drop policy if exists active_order_drafts_manage on public.active_order_drafts;
create policy active_order_drafts_manage on public.active_order_drafts
  for all using (public.has_branch_role(branch_id, 'cashier'))
  with check (public.has_branch_role(branch_id, 'cashier'));

create or replace function public.save_active_order(
  p_branch_id uuid,
  p_terminal_id uuid,
  p_service_type text,
  p_cart jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_organization_id uuid;
begin
  if auth.uid() is null or not public.has_branch_role(p_branch_id, 'cashier') then
    raise exception 'branch_access_denied';
  end if;
  if p_service_type not in ('dine_in', 'takeaway') or jsonb_typeof(p_cart) <> 'array' then
    raise exception 'invalid_active_order';
  end if;
  select b.organization_id into v_organization_id
  from public.branches b join public.terminals t on t.branch_id = b.id
  where b.id = p_branch_id and t.id = p_terminal_id and b.active and t.active;
  if v_organization_id is null then raise exception 'terminal_branch_mismatch'; end if;

  insert into public.active_order_drafts (organization_id, branch_id, terminal_id, service_type, cart, updated_by)
  values (v_organization_id, p_branch_id, p_terminal_id, p_service_type, p_cart, auth.uid())
  on conflict (branch_id, terminal_id) do update
  set service_type = excluded.service_type, cart = excluded.cart,
      updated_by = excluded.updated_by, updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.clear_active_order(p_branch_id uuid, p_terminal_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_branch_role(p_branch_id, 'cashier') then
    raise exception 'branch_access_denied';
  end if;
  delete from public.active_order_drafts where branch_id = p_branch_id and terminal_id = p_terminal_id;
end;
$$;

grant execute on function public.save_active_order(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.clear_active_order(uuid, uuid) to authenticated;

do $$
begin
  begin alter publication supabase_realtime add table public.active_order_drafts; exception when duplicate_object then null; end;
end $$;

