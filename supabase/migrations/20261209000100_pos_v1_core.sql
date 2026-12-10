-- Synkolab POS v1.0
-- Independent POS database. This migration intentionally does not reference
-- the Synkolab Backoffice MySQL schema.

create extension if not exists pgcrypto;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  default_currency char(3) not null default 'THB',
  timezone text not null default 'Asia/Bangkok',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  display_name text not null,
  locale text not null default 'th' check (locale in ('th', 'en')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  address text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table if not exists public.branch_members (
  branch_id uuid not null references public.branches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'cashier', 'kitchen', 'viewer')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (branch_id, user_id)
);

create table if not exists public.terminals (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  code text not null,
  name text not null,
  device_type text not null default 'android_tablet' check (device_type in ('android_tablet', 'desktop', 'customer_display')),
  active boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, code)
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name_th text not null,
  name_en text not null default '',
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  sku text not null,
  name_th text not null,
  name_en text not null default '',
  description_th text not null default '',
  description_en text not null default '',
  image_path text,
  active boolean not null default true,
  track_inventory boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, sku)
);

create table if not exists public.product_prices (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  price numeric(12,2) not null check (price >= 0),
  currency char(3) not null default 'THB',
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to > effective_from),
  unique (product_id, branch_id, effective_from)
);

create table if not exists public.modifier_groups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name_th text not null,
  name_en text not null default '',
  min_select integer not null default 0 check (min_select >= 0),
  max_select integer not null default 1 check (max_select >= min_select),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.modifiers (
  id uuid primary key default gen_random_uuid(),
  modifier_group_id uuid not null references public.modifier_groups(id) on delete cascade,
  name_th text not null,
  name_en text not null default '',
  price_delta numeric(12,2) not null default 0,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_modifier_groups (
  product_id uuid not null references public.products(id) on delete cascade,
  modifier_group_id uuid not null references public.modifier_groups(id) on delete cascade,
  sort_order integer not null default 0,
  primary key (product_id, modifier_group_id)
);

create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name_th text not null,
  name_en text not null default '',
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  discount_value numeric(12,2) not null check (discount_value >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  branch_id uuid not null references public.branches(id),
  terminal_id uuid not null references public.terminals(id),
  created_by uuid references public.profiles(id),
  client_order_id uuid not null,
  order_number text not null,
  status text not null default 'open' check (status in ('open', 'paid', 'voided', 'refunded')),
  service_type text not null default 'dine_in' check (service_type in ('dine_in', 'takeaway')),
  currency char(3) not null default 'THB',
  subtotal numeric(12,2) not null default 0,
  discount_total numeric(12,2) not null default 0,
  tax_total numeric(12,2) not null default 0,
  grand_total numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (terminal_id, client_order_id),
  unique (branch_id, order_number)
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name_snapshot text not null,
  sku_snapshot text not null,
  quantity numeric(10,3) not null check (quantity > 0),
  unit_price_snapshot numeric(12,2) not null check (unit_price_snapshot >= 0),
  modifier_total_snapshot numeric(12,2) not null default 0,
  line_total numeric(12,2) not null check (line_total >= 0),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.order_item_modifiers (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  modifier_id uuid not null references public.modifiers(id),
  modifier_name_snapshot text not null,
  price_delta_snapshot numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  client_payment_id uuid not null,
  method text not null check (method in ('cash', 'qr')),
  amount numeric(12,2) not null check (amount > 0),
  provider_reference text not null default '',
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'failed', 'voided')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (order_id, client_payment_id)
);

create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  sku text not null,
  name_th text not null,
  name_en text not null default '',
  unit text not null default 'unit',
  current_quantity numeric(12,3) not null default 0,
  reorder_point numeric(12,3) not null default 0,
  active boolean not null default true,
  unique (organization_id, sku)
);

create table if not exists public.recipes (
  product_id uuid not null references public.products(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  quantity numeric(12,3) not null check (quantity > 0),
  primary key (product_id, inventory_item_id)
);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id),
  order_id uuid references public.orders(id),
  quantity_delta numeric(12,3) not null,
  reason text not null check (reason in ('sale', 'purchase', 'adjustment', 'void', 'refund')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_prices_lookup on public.product_prices (product_id, branch_id, effective_from desc);
create index if not exists idx_orders_branch_date on public.orders (branch_id, created_at desc);
create index if not exists idx_order_items_order on public.order_items (order_id);
create index if not exists idx_payments_order on public.payments (order_id);
create index if not exists idx_inventory_movements_branch_date on public.inventory_movements (branch_id, created_at desc);

create or replace function public.touch_updated_at()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['organizations','profiles','branches','terminals','categories','products','modifier_groups','modifiers','promotions','orders'] loop
    execute format('drop trigger if exists %I_touch_updated_at on public.%I', t, t);
    execute format('create trigger %I_touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

create or replace function public.current_organization_id()
returns uuid language sql stable security definer set search_path = public as $$
  select organization_id from public.profiles where id = auth.uid() and active = true;
$$;

create or replace function public.has_branch_role(p_branch_id uuid, p_min_role text)
returns boolean language sql stable security definer set search_path = public as $$
  with ranks(role, rank) as (
    values ('viewer', 10), ('kitchen', 30), ('cashier', 50), ('manager', 80), ('owner', 100)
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
    values ('viewer', 10), ('kitchen', 30), ('cashier', 50), ('manager', 80), ('owner', 100)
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

create or replace function public.create_order(
  p_client_order_id uuid,
  p_branch_id uuid,
  p_terminal_id uuid,
  p_service_type text,
  p_items jsonb,
  p_payments jsonb default '[]'::jsonb
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_existing uuid;
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_organization_id uuid;
  v_item jsonb;
  v_modifier jsonb;
  v_product record;
  v_group record;
  v_modifier_record record;
  v_item_id uuid;
  v_quantity numeric;
  v_modifier_total numeric;
  v_selected_count integer;
  v_distinct_count integer;
  v_subtotal numeric := 0;
  v_payment jsonb;
  v_total_paid numeric := 0;
begin
  if auth.uid() is null then
    raise exception 'authentication_required';
  end if;
  if p_service_type not in ('dine_in', 'takeaway') then
    raise exception 'invalid_service_type';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'order_items_required';
  end if;
  if not public.has_branch_role(p_branch_id, 'cashier') then
    raise exception 'branch_access_denied';
  end if;

  select b.organization_id into v_organization_id
  from public.branches b
  join public.terminals t on t.branch_id = b.id
  where b.id = p_branch_id and t.id = p_terminal_id and b.active and t.active;
  if v_organization_id is null then
    raise exception 'terminal_branch_mismatch';
  end if;

  select id into v_existing
  from public.orders
  where terminal_id = p_terminal_id and client_order_id = p_client_order_id;
  if v_existing is not null then
    return v_existing;
  end if;

  v_order_number := to_char(current_date, 'YYYYMMDD') || '-' || upper(substr(replace(v_order_id::text, '-', ''), 1, 8));
  insert into public.orders (id, organization_id, branch_id, terminal_id, created_by, client_order_id, order_number, service_type)
  values (v_order_id, v_organization_id, p_branch_id, p_terminal_id, auth.uid(), p_client_order_id, v_order_number, p_service_type);

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_quantity := (v_item->>'quantity')::numeric;
    if v_quantity is null or v_quantity <= 0 then
      raise exception 'invalid_item_quantity';
    end if;

    select p.id, p.name_th, p.sku, pp.price
      into v_product
    from public.products p
    join lateral (
      select price
      from public.product_prices pp
      where pp.product_id = p.id
        and pp.branch_id = p_branch_id
        and pp.effective_from <= now()
        and (pp.effective_to is null or pp.effective_to > now())
      order by pp.effective_from desc
      limit 1
    ) pp on true
    where p.id = (v_item->>'product_id')::uuid and p.active;
    if not found then
      raise exception 'product_not_available';
    end if;

    v_modifier_total := 0;
    for v_group in
      select mg.id, mg.min_select, mg.max_select
      from public.product_modifier_groups pmg
      join public.modifier_groups mg on mg.id = pmg.modifier_group_id and mg.active
      where pmg.product_id = v_product.id
    loop
      select count(*)::integer, count(distinct (selected #>> '{}')::uuid)::integer
        into v_selected_count, v_distinct_count
      from jsonb_array_elements(coalesce(v_item->'modifier_ids', '[]'::jsonb)) selected
      join public.modifiers m on m.id = (selected #>> '{}')::uuid
        and m.modifier_group_id = v_group.id and m.active;
      if v_selected_count < v_group.min_select or v_selected_count > v_group.max_select or v_selected_count <> v_distinct_count then
        raise exception 'invalid_modifier_selection';
      end if;
    end loop;

    for v_modifier in select value from jsonb_array_elements(coalesce(v_item->'modifier_ids', '[]'::jsonb)) loop
      select m.id, m.name_th, m.price_delta into v_modifier_record
      from public.modifiers m
      join public.product_modifier_groups pmg on pmg.modifier_group_id = m.modifier_group_id and pmg.product_id = v_product.id
      join public.modifier_groups mg on mg.id = m.modifier_group_id and mg.active
      where m.id = (v_modifier #>> '{}')::uuid and m.active;
      if not found then
        raise exception 'modifier_not_available';
      end if;
      v_modifier_total := v_modifier_total + v_modifier_record.price_delta;
    end loop;

    v_item_id := gen_random_uuid();
    insert into public.order_items (id, order_id, product_id, product_name_snapshot, sku_snapshot, quantity, unit_price_snapshot, modifier_total_snapshot, line_total, notes)
    values (v_item_id, v_order_id, v_product.id, v_product.name_th, v_product.sku, v_quantity, v_product.price, v_modifier_total, (v_product.price + v_modifier_total) * v_quantity, coalesce(v_item->>'notes', ''));
    v_subtotal := v_subtotal + ((v_product.price + v_modifier_total) * v_quantity);

    for v_modifier in select value from jsonb_array_elements(coalesce(v_item->'modifier_ids', '[]'::jsonb)) loop
      select m.id, m.name_th, m.price_delta into v_modifier_record
      from public.modifiers m
      join public.product_modifier_groups pmg on pmg.modifier_group_id = m.modifier_group_id and pmg.product_id = v_product.id
      join public.modifier_groups mg on mg.id = m.modifier_group_id and mg.active
      where m.id = (v_modifier #>> '{}')::uuid and m.active;
      insert into public.order_item_modifiers (order_item_id, modifier_id, modifier_name_snapshot, price_delta_snapshot)
      values (v_item_id, v_modifier_record.id, v_modifier_record.name_th, v_modifier_record.price_delta);
    end loop;
  end loop;

  for v_payment in select value from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if coalesce(v_payment->>'method', '') not in ('cash', 'qr')
      or coalesce(v_payment->>'status', 'pending') not in ('pending', 'confirmed', 'failed', 'voided')
      or (v_payment->>'amount')::numeric <= 0 then
      raise exception 'invalid_payment_amount';
    end if;
    if v_payment->>'method' = 'qr' and coalesce(v_payment->>'status', 'pending') = 'confirmed' then
      raise exception 'qr_requires_provider_confirmation';
    end if;
    insert into public.payments (order_id, client_payment_id, method, amount, provider_reference, status, created_by)
    values (v_order_id, coalesce((v_payment->>'client_payment_id')::uuid, gen_random_uuid()), (v_payment->>'method'), (v_payment->>'amount')::numeric, coalesce(v_payment->>'provider_reference', ''), coalesce(v_payment->>'status', 'pending'), auth.uid());
    v_total_paid := v_total_paid + (v_payment->>'amount')::numeric;
  end loop;

  update public.orders
  set subtotal = round(v_subtotal, 2), grand_total = round(v_subtotal, 2), status = case when v_total_paid >= v_subtotal and v_total_paid > 0 then 'paid' else 'open' end
  where id = v_order_id;
  return v_order_id;
exception when unique_violation then
  select id into v_existing from public.orders where terminal_id = p_terminal_id and client_order_id = p_client_order_id;
  if v_existing is not null then return v_existing; end if;
  raise;
end;
$$;

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.branches enable row level security;
alter table public.branch_members enable row level security;
alter table public.terminals enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_prices enable row level security;
alter table public.modifier_groups enable row level security;
alter table public.modifiers enable row level security;
alter table public.product_modifier_groups enable row level security;
alter table public.promotions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_item_modifiers enable row level security;
alter table public.payments enable row level security;
alter table public.inventory_items enable row level security;
alter table public.recipes enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.audit_logs enable row level security;

create policy organizations_select on public.organizations for select using (id = public.current_organization_id());
create policy profiles_select on public.profiles for select using (id = auth.uid() or organization_id = public.current_organization_id());
create policy profiles_update_self on public.profiles for update using (id = auth.uid());
create policy branches_access on public.branches for select using (organization_id = public.current_organization_id());
create policy branches_manage on public.branches for all using (public.has_organization_role(organization_id, 'manager'));
create policy branch_members_access on public.branch_members for select using (public.has_branch_role(branch_id, 'viewer'));
create policy terminals_access on public.terminals for select using (public.has_branch_role(branch_id, 'viewer'));
create policy terminals_manage on public.terminals for all using (public.has_branch_role(branch_id, 'manager'));

create policy categories_access on public.categories for select using (organization_id = public.current_organization_id());
create policy categories_manage on public.categories for all using (public.has_organization_role(organization_id, 'manager'));
create policy products_access on public.products for select using (organization_id = public.current_organization_id());
create policy products_manage on public.products for all using (public.has_organization_role(organization_id, 'manager'));
create policy product_prices_access on public.product_prices for select using (public.has_branch_role(branch_id, 'viewer'));
create policy product_prices_manage on public.product_prices for all using (public.has_branch_role(branch_id, 'manager'));
create policy modifier_groups_access on public.modifier_groups for select using (organization_id = public.current_organization_id());
create policy modifier_groups_manage on public.modifier_groups for all using (public.has_organization_role(organization_id, 'manager'));
create policy modifiers_access on public.modifiers for select using (exists (select 1 from public.modifier_groups mg where mg.id = modifier_group_id and mg.organization_id = public.current_organization_id()));
create policy modifiers_manage on public.modifiers for all using (exists (select 1 from public.modifier_groups mg where mg.id = modifier_group_id and public.has_organization_role(mg.organization_id, 'manager')));
create policy product_modifier_groups_access on public.product_modifier_groups for select using (exists (select 1 from public.products p where p.id = product_id and p.organization_id = public.current_organization_id()));
create policy product_modifier_groups_manage on public.product_modifier_groups for all using (exists (select 1 from public.products p where p.id = product_id and public.has_organization_role(p.organization_id, 'manager')));
create policy promotions_access on public.promotions for select using (organization_id = public.current_organization_id());
create policy promotions_manage on public.promotions for all using (public.has_organization_role(organization_id, 'manager'));

create policy orders_access on public.orders for select using (public.has_branch_role(branch_id, 'viewer'));
create policy orders_manager_update on public.orders for update using (public.has_branch_role(branch_id, 'manager'));
create policy order_items_access on public.order_items for select using (exists (select 1 from public.orders o where o.id = order_id and public.has_branch_role(o.branch_id, 'viewer')));
create policy order_item_modifiers_access on public.order_item_modifiers for select using (exists (select 1 from public.order_items oi join public.orders o on o.id = oi.order_id where oi.id = order_item_id and public.has_branch_role(o.branch_id, 'viewer')));
create policy payments_access on public.payments for select using (exists (select 1 from public.orders o where o.id = order_id and public.has_branch_role(o.branch_id, 'viewer')));
create policy payments_manager_update on public.payments for update using (exists (select 1 from public.orders o where o.id = order_id and public.has_branch_role(o.branch_id, 'manager')));

create policy inventory_access on public.inventory_items for select using (organization_id = public.current_organization_id());
create policy inventory_manage on public.inventory_items for all using (public.has_organization_role(organization_id, 'manager'));
create policy recipes_access on public.recipes for select using (exists (select 1 from public.products p where p.id = product_id and p.organization_id = public.current_organization_id()));
create policy movements_access on public.inventory_movements for select using (public.has_branch_role(branch_id, 'viewer'));
create policy audit_access on public.audit_logs for select using (organization_id = public.current_organization_id() and public.has_branch_role(coalesce(branch_id, '00000000-0000-0000-0000-000000000000'), 'manager'));

do $$
begin
  begin alter publication supabase_realtime add table public.orders; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.order_items; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.payments; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.terminals; exception when duplicate_object then null; end;
end $$;
