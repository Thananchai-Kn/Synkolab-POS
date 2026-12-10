-- Synkolab POS v1.0 Store Operations core.
-- Staff POS, Customer Display, and Store Operations share this POS database.

alter table public.inventory_items
  add column if not exists base_unit text not null default 'unit',
  add column if not exists purchase_unit text not null default 'unit',
  add column if not exists purchase_to_base numeric(12,3) not null default 1,
  add column if not exists last_cost numeric(12,4) not null default 0,
  add column if not exists average_cost numeric(12,4) not null default 0,
  add column if not exists reorder_quantity numeric(12,3) not null default 0,
  add column if not exists track_lot boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

alter table public.order_items
  add column if not exists unit_cost_snapshot numeric(12,4) not null default 0,
  add column if not exists cost_total_snapshot numeric(12,2) not null default 0;

alter table public.inventory_movements
  add column if not exists source_type text not null default 'manual',
  add column if not exists source_id uuid,
  add column if not exists unit_cost numeric(12,4) not null default 0,
  add column if not exists idempotency_key text;

create unique index if not exists uq_inventory_movements_idempotency
  on public.inventory_movements (idempotency_key)
  where idempotency_key is not null;

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  contact_name text not null default '',
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  tax_id text not null default '',
  payment_terms_days integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table if not exists public.branch_inventory (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  quantity_on_hand numeric(12,3) not null default 0,
  quantity_reserved numeric(12,3) not null default 0,
  reorder_point numeric(12,3) not null default 0,
  average_cost numeric(12,4) not null default 0,
  updated_at timestamptz not null default now(),
  unique (branch_id, inventory_item_id)
);

create table if not exists public.inventory_lots (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  lot_number text not null default '',
  expires_at date,
  quantity_on_hand numeric(12,3) not null default 0,
  unit_cost numeric(12,4) not null default 0,
  received_at timestamptz not null default now()
);

create table if not exists public.product_costs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  unit_cost numeric(12,4) not null,
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  source text not null default 'recipe' check (source in ('recipe', 'manual', 'import')),
  created_at timestamptz not null default now(),
  unique (product_id, branch_id, effective_from)
);

create table if not exists public.recipe_versions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  version_no integer not null,
  yield_quantity numeric(12,3) not null default 1,
  waste_percent numeric(5,2) not null default 0,
  active boolean not null default true,
  effective_from timestamptz not null default now(),
  created_by uuid references public.profiles(id),
  unique (product_id, version_no)
);

create table if not exists public.recipe_lines (
  recipe_version_id uuid not null references public.recipe_versions(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id),
  quantity numeric(12,3) not null,
  primary key (recipe_version_id, inventory_item_id)
);

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id),
  order_number text not null,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'partially_received', 'received', 'cancelled')),
  ordered_at timestamptz not null default now(),
  expected_at timestamptz,
  subtotal numeric(12,2) not null default 0,
  tax_total numeric(12,2) not null default 0,
  extra_cost numeric(12,2) not null default 0,
  grand_total numeric(12,2) not null default 0,
  notes text not null default '',
  created_by uuid references public.profiles(id),
  approved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, order_number)
);

create table if not exists public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id),
  quantity_ordered numeric(12,3) not null,
  quantity_received numeric(12,3) not null default 0,
  unit_cost numeric(12,4) not null,
  line_total numeric(12,2) generated always as (round(quantity_ordered * unit_cost, 2)) stored,
  unique (purchase_order_id, inventory_item_id)
);

create table if not exists public.purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid references public.purchase_orders(id),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id),
  receipt_number text not null,
  invoice_number text not null default '',
  received_at timestamptz not null default now(),
  subtotal numeric(12,2) not null default 0,
  tax_total numeric(12,2) not null default 0,
  grand_total numeric(12,2) not null default 0,
  notes text not null default '',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (branch_id, receipt_number)
);

create table if not exists public.purchase_receipt_items (
  id uuid primary key default gen_random_uuid(),
  purchase_receipt_id uuid not null references public.purchase_receipts(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id),
  quantity_received numeric(12,3) not null,
  unit_cost numeric(12,4) not null,
  lot_number text not null default '',
  expires_at date
);

create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name_th text not null,
  name_en text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, name_th)
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  expense_category_id uuid not null references public.expense_categories(id),
  supplier_id uuid references public.suppliers(id),
  expense_number text not null,
  expense_date date not null default current_date,
  description text not null default '',
  amount numeric(12,2) not null,
  payment_method text not null default 'cash' check (payment_method in ('cash', 'qr', 'transfer', 'card', 'credit')),
  status text not null default 'draft' check (status in ('draft', 'approved', 'paid', 'voided')),
  receipt_path text,
  created_by uuid references public.profiles(id),
  approved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, expense_number)
);

create table if not exists public.financial_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  entry_type text not null check (entry_type in ('income', 'expense', 'cost_of_goods')),
  source_type text not null check (source_type in ('order', 'payment', 'expense', 'purchase_receipt', 'manual')),
  source_id uuid,
  entry_date date not null default current_date,
  amount numeric(12,2) not null,
  payment_method text,
  description text not null default '',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (entry_type, source_type, source_id)
);

create table if not exists public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id) on delete cascade,
  terminal_id uuid not null references public.terminals(id),
  opened_by uuid not null references public.profiles(id),
  closed_by uuid references public.profiles(id),
  opening_cash numeric(12,2) not null default 0,
  expected_cash numeric(12,2) not null default 0,
  closing_cash numeric(12,2),
  difference numeric(12,2),
  status text not null default 'open' check (status in ('open', 'closed', 'voided')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  cash_session_id uuid not null references public.cash_sessions(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  movement_type text not null check (movement_type in ('float', 'sale', 'expense', 'withdrawal', 'adjustment')),
  amount numeric(12,2) not null,
  direction text not null check (direction in ('in', 'out')),
  reference_id uuid,
  note text not null default '',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_branch_inventory_item on public.branch_inventory (branch_id, inventory_item_id);
create index if not exists idx_inventory_lots_expiry on public.inventory_lots (branch_id, expires_at);
create index if not exists idx_purchase_orders_branch_date on public.purchase_orders (branch_id, ordered_at desc);
create index if not exists idx_purchase_receipts_branch_date on public.purchase_receipts (branch_id, received_at desc);
create index if not exists idx_expenses_branch_date on public.expenses (branch_id, expense_date desc);
create index if not exists idx_financial_entries_branch_date on public.financial_entries (branch_id, entry_date desc);

do $$
declare
  t text;
begin
  foreach t in array array['inventory_items', 'suppliers', 'purchase_orders', 'expenses'] loop
    execute format('drop trigger if exists %I_touch_updated_at on public.%I', t, t);
    execute format('create trigger %I_touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

alter table public.suppliers enable row level security;
alter table public.branch_inventory enable row level security;
alter table public.inventory_lots enable row level security;
alter table public.product_costs enable row level security;
alter table public.recipe_versions enable row level security;
alter table public.recipe_lines enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.purchase_receipts enable row level security;
alter table public.purchase_receipt_items enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expenses enable row level security;
alter table public.financial_entries enable row level security;
alter table public.cash_sessions enable row level security;
alter table public.cash_movements enable row level security;

drop policy if exists suppliers_access on public.suppliers;
create policy suppliers_access on public.suppliers for select using (organization_id = public.current_organization_id());
drop policy if exists suppliers_manage on public.suppliers;
create policy suppliers_manage on public.suppliers for all using (public.has_organization_role(organization_id, 'manager')) with check (public.has_organization_role(organization_id, 'manager'));

drop policy if exists branch_inventory_access on public.branch_inventory;
create policy branch_inventory_access on public.branch_inventory for select using (public.has_branch_role(branch_id, 'viewer'));
drop policy if exists branch_inventory_manage on public.branch_inventory;
create policy branch_inventory_manage on public.branch_inventory for all using (public.has_branch_role(branch_id, 'manager')) with check (public.has_branch_role(branch_id, 'manager'));
drop policy if exists inventory_lots_access on public.inventory_lots;
create policy inventory_lots_access on public.inventory_lots for select using (public.has_branch_role(branch_id, 'viewer'));
drop policy if exists inventory_lots_manage on public.inventory_lots;
create policy inventory_lots_manage on public.inventory_lots for all using (public.has_branch_role(branch_id, 'manager')) with check (public.has_branch_role(branch_id, 'manager'));

drop policy if exists product_costs_access on public.product_costs;
create policy product_costs_access on public.product_costs for select using (public.has_branch_role(branch_id, 'viewer'));
drop policy if exists product_costs_manage on public.product_costs;
create policy product_costs_manage on public.product_costs for all using (public.has_branch_role(branch_id, 'manager')) with check (public.has_branch_role(branch_id, 'manager'));
drop policy if exists recipe_versions_access on public.recipe_versions;
create policy recipe_versions_access on public.recipe_versions for select using (exists (select 1 from public.products p where p.id = product_id and p.organization_id = public.current_organization_id()));
drop policy if exists recipe_versions_manage on public.recipe_versions;
create policy recipe_versions_manage on public.recipe_versions for all using (exists (select 1 from public.products p where p.id = product_id and public.has_organization_role(p.organization_id, 'manager'))) with check (exists (select 1 from public.products p where p.id = product_id and public.has_organization_role(p.organization_id, 'manager')));
drop policy if exists recipe_lines_access on public.recipe_lines;
create policy recipe_lines_access on public.recipe_lines for select using (exists (select 1 from public.recipe_versions rv join public.products p on p.id = rv.product_id where rv.id = recipe_version_id and p.organization_id = public.current_organization_id()));
drop policy if exists recipe_lines_manage on public.recipe_lines;
create policy recipe_lines_manage on public.recipe_lines for all using (exists (select 1 from public.recipe_versions rv join public.products p on p.id = rv.product_id where rv.id = recipe_version_id and public.has_organization_role(p.organization_id, 'manager'))) with check (exists (select 1 from public.recipe_versions rv join public.products p on p.id = rv.product_id where rv.id = recipe_version_id and public.has_organization_role(p.organization_id, 'manager')));

drop policy if exists purchase_orders_access on public.purchase_orders;
create policy purchase_orders_access on public.purchase_orders for select using (public.has_branch_role(branch_id, 'viewer'));
drop policy if exists purchase_orders_manage on public.purchase_orders;
create policy purchase_orders_manage on public.purchase_orders for all using (public.has_branch_role(branch_id, 'manager')) with check (public.has_branch_role(branch_id, 'manager'));
drop policy if exists purchase_order_items_access on public.purchase_order_items;
create policy purchase_order_items_access on public.purchase_order_items for select using (exists (select 1 from public.purchase_orders po where po.id = purchase_order_id and public.has_branch_role(po.branch_id, 'viewer')));
drop policy if exists purchase_order_items_manage on public.purchase_order_items;
create policy purchase_order_items_manage on public.purchase_order_items for all using (exists (select 1 from public.purchase_orders po where po.id = purchase_order_id and public.has_branch_role(po.branch_id, 'manager'))) with check (exists (select 1 from public.purchase_orders po where po.id = purchase_order_id and public.has_branch_role(po.branch_id, 'manager')));
drop policy if exists purchase_receipts_access on public.purchase_receipts;
create policy purchase_receipts_access on public.purchase_receipts for select using (public.has_branch_role(branch_id, 'viewer'));
drop policy if exists purchase_receipts_manage on public.purchase_receipts;
create policy purchase_receipts_manage on public.purchase_receipts for all using (public.has_branch_role(branch_id, 'manager')) with check (public.has_branch_role(branch_id, 'manager'));
drop policy if exists purchase_receipt_items_access on public.purchase_receipt_items;
create policy purchase_receipt_items_access on public.purchase_receipt_items for select using (exists (select 1 from public.purchase_receipts pr where pr.id = purchase_receipt_id and public.has_branch_role(pr.branch_id, 'viewer')));
drop policy if exists purchase_receipt_items_manage on public.purchase_receipt_items;
create policy purchase_receipt_items_manage on public.purchase_receipt_items for all using (exists (select 1 from public.purchase_receipts pr where pr.id = purchase_receipt_id and public.has_branch_role(pr.branch_id, 'manager'))) with check (exists (select 1 from public.purchase_receipts pr where pr.id = purchase_receipt_id and public.has_branch_role(pr.branch_id, 'manager')));

drop policy if exists expense_categories_access on public.expense_categories;
create policy expense_categories_access on public.expense_categories for select using (organization_id = public.current_organization_id());
drop policy if exists expense_categories_manage on public.expense_categories;
create policy expense_categories_manage on public.expense_categories for all using (public.has_organization_role(organization_id, 'manager')) with check (public.has_organization_role(organization_id, 'manager'));
drop policy if exists expenses_access on public.expenses;
create policy expenses_access on public.expenses for select using (public.has_branch_role(branch_id, 'viewer'));
drop policy if exists expenses_manage on public.expenses;
create policy expenses_manage on public.expenses for all using (public.has_branch_role(branch_id, 'manager')) with check (public.has_branch_role(branch_id, 'manager'));
drop policy if exists financial_entries_access on public.financial_entries;
create policy financial_entries_access on public.financial_entries for select using (public.has_branch_role(branch_id, 'viewer'));
drop policy if exists financial_entries_manage on public.financial_entries;
create policy financial_entries_manage on public.financial_entries for all using (public.has_branch_role(branch_id, 'manager')) with check (public.has_branch_role(branch_id, 'manager'));
drop policy if exists cash_sessions_access on public.cash_sessions;
create policy cash_sessions_access on public.cash_sessions for select using (public.has_branch_role(branch_id, 'viewer'));
drop policy if exists cash_sessions_manage on public.cash_sessions;
create policy cash_sessions_manage on public.cash_sessions for all using (public.has_branch_role(branch_id, 'cashier')) with check (public.has_branch_role(branch_id, 'cashier'));
drop policy if exists cash_movements_access on public.cash_movements;
create policy cash_movements_access on public.cash_movements for select using (public.has_branch_role(branch_id, 'viewer'));
drop policy if exists cash_movements_manage on public.cash_movements;
create policy cash_movements_manage on public.cash_movements for all using (public.has_branch_role(branch_id, 'cashier')) with check (public.has_branch_role(branch_id, 'cashier'));

do $$
begin
  begin alter publication supabase_realtime add table public.branch_inventory; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.purchase_orders; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.purchase_receipts; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.expenses; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.financial_entries; exception when duplicate_object then null; end;
end $$;

create or replace view public.v_inventory_status as
select bi.branch_id, b.name as branch_name, bi.inventory_item_id, ii.sku, ii.name_th, ii.name_en,
       ii.base_unit, bi.quantity_on_hand, bi.quantity_reserved, bi.reorder_point, bi.average_cost,
       (bi.quantity_on_hand - bi.quantity_reserved) <= bi.reorder_point as low_stock, bi.updated_at
from public.branch_inventory bi
join public.branches b on b.id = bi.branch_id
join public.inventory_items ii on ii.id = bi.inventory_item_id;

create or replace view public.v_daily_sales as
select o.organization_id, o.branch_id, date_trunc('day', o.created_at)::date as sale_date,
       count(*) filter (where o.status = 'paid') as paid_orders,
       coalesce(sum(o.grand_total) filter (where o.status = 'paid'), 0)::numeric(12,2) as gross_sales,
       coalesce(sum(o.discount_total) filter (where o.status = 'paid'), 0)::numeric(12,2) as discounts,
       coalesce(sum(oi.cost_total_snapshot) filter (where o.status = 'paid'), 0)::numeric(12,2) as cost_of_goods
from public.orders o
left join public.order_items oi on oi.order_id = o.id
group by o.organization_id, o.branch_id, date_trunc('day', o.created_at)::date;

create or replace view public.v_profit_loss_daily as
select organization_id, branch_id, sale_date as entry_date, gross_sales as income, cost_of_goods,
       0::numeric(12,2) as expenses, (gross_sales - cost_of_goods)::numeric(12,2) as gross_profit
from public.v_daily_sales
union all
select e.organization_id, e.branch_id, e.expense_date, 0::numeric(12,2), 0::numeric(12,2),
       e.amount, (-e.amount)::numeric(12,2)
from public.expenses e
where e.status = 'paid';
