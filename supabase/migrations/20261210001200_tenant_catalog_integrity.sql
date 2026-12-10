-- Tenant integrity hardening for installations with multiple organizations.
-- These triggers protect cross-tenant links even when an RPC runs as a
-- security-definer function.

create or replace function public.validate_product_tenant_links()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.categories c
    where c.id = new.category_id and c.organization_id = new.organization_id
  ) then
    raise exception 'product_category_organization_mismatch';
  end if;
  return new;
end;
$$;

drop trigger if exists products_validate_tenant_links on public.products;
create trigger products_validate_tenant_links
before insert or update of organization_id, category_id on public.products
for each row execute function public.validate_product_tenant_links();

create or replace function public.validate_product_price_tenant_links()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.products p
    join public.branches b on b.id = new.branch_id
    where p.id = new.product_id and p.organization_id = b.organization_id
  ) then
    raise exception 'product_price_organization_mismatch';
  end if;
  return new;
end;
$$;

drop trigger if exists product_prices_validate_tenant_links on public.product_prices;
create trigger product_prices_validate_tenant_links
before insert or update of product_id, branch_id on public.product_prices
for each row execute function public.validate_product_price_tenant_links();

create or replace function public.validate_purchase_order_tenant_links()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.branches b
    join public.suppliers s on s.id = new.supplier_id and s.organization_id = b.organization_id
    where b.id = new.branch_id and b.organization_id = new.organization_id
  ) then
    raise exception 'purchase_order_organization_mismatch';
  end if;
  return new;
end;
$$;

drop trigger if exists purchase_orders_validate_tenant_links on public.purchase_orders;
create trigger purchase_orders_validate_tenant_links
before insert or update of organization_id, branch_id, supplier_id on public.purchase_orders
for each row execute function public.validate_purchase_order_tenant_links();

create or replace function public.validate_branch_member_tenant_links()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.branches b
    join public.profiles p on p.id = new.user_id and p.organization_id = b.organization_id
    where b.id = new.branch_id
  ) then
    raise exception 'branch_member_organization_mismatch';
  end if;
  return new;
end;
$$;

drop trigger if exists branch_members_validate_tenant_links on public.branch_members;
create trigger branch_members_validate_tenant_links
before insert or update of branch_id, user_id on public.branch_members
for each row execute function public.validate_branch_member_tenant_links();

-- New shops get a staff terminal and a paired customer-display terminal.
create or replace function public.bootstrap_organization(
  p_organization_name text,
  p_organization_slug text,
  p_branch_code text,
  p_branch_name text,
  p_terminal_code text,
  p_terminal_name text
)
returns table (organization_id uuid, branch_id uuid, terminal_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_organization_id uuid;
  v_branch_id uuid;
  v_terminal_id uuid;
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  if exists (select 1 from public.profiles where id = auth.uid()) then raise exception 'organization_already_bootstrapped'; end if;
  if trim(coalesce(p_organization_name, '')) = '' or trim(coalesce(p_organization_slug, '')) = ''
    or trim(coalesce(p_branch_code, '')) = '' or trim(coalesce(p_branch_name, '')) = ''
    or trim(coalesce(p_terminal_code, '')) = '' or trim(coalesce(p_terminal_name, '')) = '' then
    raise exception 'organization_setup_required';
  end if;
  if lower(trim(p_organization_slug)) !~ '^[a-z0-9]+([a-z0-9-]*[a-z0-9]+)?$' then raise exception 'invalid_organization_slug'; end if;

  insert into public.organizations (name, slug) values (trim(p_organization_name), lower(trim(p_organization_slug))) returning id into v_organization_id;
  insert into public.branches (organization_id, code, name) values (v_organization_id, upper(trim(p_branch_code)), trim(p_branch_name)) returning id into v_branch_id;
  insert into public.terminals (branch_id, code, name, device_type) values (v_branch_id, upper(trim(p_terminal_code)), trim(p_terminal_name), 'android_tablet') returning id into v_terminal_id;
  insert into public.terminals (branch_id, code, name, device_type)
  values (v_branch_id, upper(trim(p_terminal_code)) || '-CD', 'Customer Display 01', 'customer_display');
  insert into public.categories (organization_id, name_th, name_en, sort_order) values
    (v_organization_id, 'กาแฟ', 'Coffee', 1),
    (v_organization_id, 'เครื่องดื่ม', 'Beverages', 2),
    (v_organization_id, 'อาหารว่าง', 'Snacks', 3);
  insert into public.expense_categories (organization_id, name_th, name_en) values
    (v_organization_id, 'ค่าวัตถุดิบ', 'Ingredients'),
    (v_organization_id, 'ค่าสาธารณูปโภค', 'Utilities'),
    (v_organization_id, 'ค่าใช้จ่ายทั่วไป', 'General Expenses');
  insert into public.profiles (id, organization_id, display_name) values (auth.uid(), v_organization_id, coalesce(auth.jwt()->>'email', 'Owner'));
  insert into public.branch_members (branch_id, user_id, role) values (v_branch_id, auth.uid(), 'owner');
  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_organization_id, v_branch_id, auth.uid(), 'bootstrap_organization', 'organization', v_organization_id, jsonb_build_object('terminal_id', v_terminal_id, 'customer_display_code', upper(trim(p_terminal_code)) || '-CD'));
  return query select v_organization_id, v_branch_id, v_terminal_id;
end;
$$;

revoke all on function public.bootstrap_organization(text, text, text, text, text, text) from public;
grant execute on function public.bootstrap_organization(text, text, text, text, text, text) to authenticated;
