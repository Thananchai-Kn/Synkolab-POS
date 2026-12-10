-- Synkolab POS v1.0 catalog, recipe, supplier, and stock administration.

create or replace function public.create_supplier(
  p_organization_id uuid,
  p_code text,
  p_name text,
  p_contact_name text default '',
  p_phone text default '',
  p_email text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  if auth.uid() is null or p_organization_id <> public.current_organization_id() or not public.has_organization_role(p_organization_id, 'manager') then
    raise exception 'organization_access_denied';
  end if;
  insert into public.suppliers (id, organization_id, code, name, contact_name, phone, email)
  values (v_id, p_organization_id, trim(p_code), trim(p_name), trim(coalesce(p_contact_name, '')), trim(coalesce(p_phone, '')), trim(coalesce(p_email, '')));
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_organization_id, auth.uid(), 'create_supplier', 'supplier', v_id, jsonb_build_object('code', p_code));
  return v_id;
end;
$$;

create or replace function public.create_product_with_price(
  p_organization_id uuid,
  p_branch_id uuid,
  p_category_id uuid,
  p_sku text,
  p_name_th text,
  p_name_en text,
  p_price numeric
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product_id uuid := gen_random_uuid();
begin
  if auth.uid() is null or p_organization_id <> public.current_organization_id() or not public.has_branch_role(p_branch_id, 'manager') then
    raise exception 'branch_access_denied';
  end if;
  if p_price < 0 or trim(p_sku) = '' or trim(p_name_th) = '' then
    raise exception 'invalid_product';
  end if;
  insert into public.products (id, organization_id, category_id, sku, name_th, name_en)
  values (v_product_id, p_organization_id, p_category_id, trim(p_sku), trim(p_name_th), trim(coalesce(p_name_en, '')));
  insert into public.product_prices (product_id, branch_id, price, effective_from)
  values (v_product_id, p_branch_id, p_price, now());
  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_organization_id, p_branch_id, auth.uid(), 'create_product', 'product', v_product_id, jsonb_build_object('sku', p_sku, 'price', p_price));
  return v_product_id;
end;
$$;

create or replace function public.save_recipe_version(
  p_product_id uuid,
  p_branch_id uuid,
  p_yield_quantity numeric,
  p_waste_percent numeric,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product record;
  v_recipe_id uuid := gen_random_uuid();
  v_item jsonb;
  v_version integer;
  v_quantity numeric;
  v_cost numeric := 0;
  v_average_cost numeric;
begin
  select p.id, p.organization_id into v_product
  from public.products p
  join public.branches b on b.organization_id = p.organization_id and b.id = p_branch_id
  where p.id = p_product_id;
  if not found or auth.uid() is null or not public.has_branch_role(p_branch_id, 'manager') then
    raise exception 'branch_access_denied';
  end if;
  if p_yield_quantity <= 0 or p_waste_percent < 0 or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'invalid_recipe';
  end if;

  select coalesce(max(version_no), 0) + 1 into v_version from public.recipe_versions where product_id = p_product_id;
  update public.recipe_versions set active = false where product_id = p_product_id and active;
  insert into public.recipe_versions (id, product_id, version_no, yield_quantity, waste_percent, active, created_by)
  values (v_recipe_id, p_product_id, v_version, p_yield_quantity, p_waste_percent, true, auth.uid());

  for v_item in select value from jsonb_array_elements(p_lines) loop
    v_quantity := (v_item->>'quantity')::numeric;
    select coalesce(bi.average_cost, ii.average_cost, ii.last_cost, 0) into v_average_cost
    from public.inventory_items ii
    left join public.branch_inventory bi on bi.inventory_item_id = ii.id and bi.branch_id = p_branch_id
    where ii.id = (v_item->>'inventory_item_id')::uuid and ii.organization_id = v_product.organization_id and ii.active;
    if not found or v_quantity is null or v_quantity <= 0 then
      raise exception 'invalid_recipe_line';
    end if;
    insert into public.recipe_lines (recipe_version_id, inventory_item_id, quantity)
    values (v_recipe_id, (v_item->>'inventory_item_id')::uuid, v_quantity);
    v_cost := v_cost + (v_quantity * coalesce(v_average_cost, 0));
  end loop;

  insert into public.product_costs (product_id, branch_id, unit_cost, source, effective_from)
  values (p_product_id, p_branch_id, round((v_cost / p_yield_quantity) * (1 + p_waste_percent / 100), 4), 'recipe', now());
  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_product.organization_id, p_branch_id, auth.uid(), 'save_recipe_version', 'recipe_version', v_recipe_id, jsonb_build_object('version_no', v_version));
  return v_recipe_id;
end;
$$;

create or replace function public.adjust_branch_inventory(
  p_branch_id uuid,
  p_inventory_item_id uuid,
  p_quantity_delta numeric,
  p_reason text,
  p_note text default '',
  p_idempotency_key text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_movement_id uuid;
  v_cost numeric;
begin
  if auth.uid() is null or not public.has_branch_role(p_branch_id, 'manager') then
    raise exception 'branch_access_denied';
  end if;
  if p_quantity_delta = 0 or p_reason not in ('adjustment', 'purchase', 'void', 'refund') then
    raise exception 'invalid_inventory_adjustment';
  end if;
  select coalesce(bi.average_cost, ii.average_cost, ii.last_cost, 0) into v_cost
  from public.inventory_items ii
  left join public.branch_inventory bi on bi.inventory_item_id = ii.id and bi.branch_id = p_branch_id
  where ii.id = p_inventory_item_id and ii.active;
  if not found then
    raise exception 'inventory_item_not_found';
  end if;

  insert into public.inventory_movements (branch_id, inventory_item_id, quantity_delta, reason, source_type, unit_cost, idempotency_key)
  values (p_branch_id, p_inventory_item_id, p_quantity_delta, p_reason, 'manual', v_cost, p_idempotency_key)
  on conflict (idempotency_key) do nothing
  returning id into v_movement_id;
  if v_movement_id is null then
    return;
  end if;

  insert into public.branch_inventory (branch_id, inventory_item_id, quantity_on_hand, average_cost)
  values (p_branch_id, p_inventory_item_id, p_quantity_delta, v_cost)
  on conflict (branch_id, inventory_item_id) do update
  set quantity_on_hand = branch_inventory.quantity_on_hand + excluded.quantity_on_hand,
      updated_at = now();
  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, metadata)
  select b.organization_id, p_branch_id, auth.uid(), 'adjust_inventory', 'inventory_item', jsonb_build_object('inventory_item_id', p_inventory_item_id, 'quantity_delta', p_quantity_delta, 'reason', p_reason, 'note', p_note)
  from public.branches b where b.id = p_branch_id;
end;
$$;

grant execute on function public.create_supplier(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.create_product_with_price(uuid, uuid, uuid, text, text, text, numeric) to authenticated;
grant execute on function public.save_recipe_version(uuid, uuid, numeric, numeric, jsonb) to authenticated;
grant execute on function public.adjust_branch_inventory(uuid, uuid, numeric, text, text, text) to authenticated;
