-- Synkolab POS v1.0 inventory workflows.
-- Paid orders consume recipe quantities exactly once; purchase receipts add stock exactly once.

create or replace function public.post_paid_order_inventory(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
  v_recipe record;
  v_movement_id uuid;
  v_line_cost numeric(12,4);
  v_line_quantity numeric(12,3);
  v_key text;
begin
  select id, organization_id, branch_id, status, grand_total
    into v_order
  from public.orders
  where id = p_order_id;

  if not found or v_order.status <> 'paid' then
    return;
  end if;

  if auth.uid() is not null and not public.has_branch_role(v_order.branch_id, 'cashier') then
    raise exception 'branch_access_denied';
  end if;

  for v_item in
    select oi.id, oi.product_id, oi.quantity
    from public.order_items oi
    where oi.order_id = p_order_id
  loop
    v_line_cost := 0;
    v_line_quantity := 0;

    for v_recipe in
      select rl.inventory_item_id,
             (rl.quantity / nullif(rv.yield_quantity, 0)) * v_item.quantity * (1 + rv.waste_percent / 100) as required_quantity,
             coalesce(bi.average_cost, ii.average_cost, ii.last_cost, 0) as unit_cost
      from (
        select distinct on (product_id) id, product_id, yield_quantity, waste_percent
        from public.recipe_versions
        where active
        order by product_id, version_no desc
      ) rv
      join public.recipe_lines rl on rl.recipe_version_id = rv.id
      join public.inventory_items ii on ii.id = rl.inventory_item_id and ii.active
      left join public.branch_inventory bi on bi.inventory_item_id = ii.id and bi.branch_id = v_order.branch_id
      where rv.product_id = v_item.product_id
    loop
      v_key := format('sale:%s:%s:%s', p_order_id, v_item.id, v_recipe.inventory_item_id);
      v_movement_id := null;

      insert into public.inventory_movements (
        branch_id, inventory_item_id, order_id, quantity_delta, reason,
        source_type, source_id, unit_cost, idempotency_key
      )
      values (
        v_order.branch_id, v_recipe.inventory_item_id, p_order_id,
        -v_recipe.required_quantity, 'sale', 'order_item', v_item.id,
        v_recipe.unit_cost, v_key
      )
      on conflict (idempotency_key) do nothing
      returning id into v_movement_id;

      if v_movement_id is not null then
        update public.branch_inventory
        set quantity_on_hand = quantity_on_hand - v_recipe.required_quantity,
            updated_at = now()
        where branch_id = v_order.branch_id
          and inventory_item_id = v_recipe.inventory_item_id;
      end if;

      v_line_quantity := v_line_quantity + v_recipe.required_quantity;
      v_line_cost := v_line_cost + (v_recipe.required_quantity * v_recipe.unit_cost);
    end loop;

    update public.order_items
    set unit_cost_snapshot = case when v_item.quantity > 0 then round(v_line_cost / v_item.quantity, 4) else 0 end,
        cost_total_snapshot = round(v_line_cost, 2)
    where id = v_item.id;
  end loop;

  insert into public.financial_entries (
    organization_id, branch_id, entry_type, source_type, source_id,
    entry_date, amount, payment_method, description
  )
  select v_order.organization_id,
         v_order.branch_id,
         'income',
         'order',
         p_order_id,
         current_date,
         v_order.grand_total,
         coalesce(string_agg(distinct p.method, ','), 'unknown'),
         'รายรับจาก POS ' || p_order_id::text
  from public.payments p
  where p.order_id = p_order_id
    and p.status = 'confirmed'
  on conflict (entry_type, source_type, source_id) do nothing;

  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    v_order.organization_id, v_order.branch_id, auth.uid(), 'post_paid_order', 'order', p_order_id,
    jsonb_build_object('inventory_posted', true, 'financial_entry_posted', true)
  );
end;
$$;

create or replace function public.after_order_paid_inventory()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'paid' then
    if tg_op = 'INSERT' then
      perform public.post_paid_order_inventory(new.id);
    elsif old.status is distinct from 'paid' then
      perform public.post_paid_order_inventory(new.id);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_post_paid_inventory on public.orders;
create trigger orders_post_paid_inventory
after insert or update of status on public.orders
for each row execute function public.after_order_paid_inventory();

create or replace function public.receive_purchase_receipt(p_receipt_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_receipt record;
  v_item record;
  v_movement_id uuid;
  v_key text;
begin
  select id, organization_id, branch_id, supplier_id, receipt_number, purchase_order_id
    into v_receipt
  from public.purchase_receipts
  where id = p_receipt_id;

  if not found then
    raise exception 'purchase_receipt_not_found';
  end if;
  if auth.uid() is null or not public.has_branch_role(v_receipt.branch_id, 'manager') then
    raise exception 'branch_access_denied';
  end if;

  for v_item in
    select id, inventory_item_id, quantity_received, unit_cost, lot_number, expires_at
    from public.purchase_receipt_items
    where purchase_receipt_id = p_receipt_id
  loop
    if v_item.quantity_received <= 0 or v_item.unit_cost < 0 then
      raise exception 'invalid_purchase_receipt_item';
    end if;

    v_key := format('receipt:%s:%s', p_receipt_id, v_item.id);
    v_movement_id := null;

    insert into public.inventory_movements (
      branch_id, inventory_item_id, quantity_delta, reason,
      source_type, source_id, unit_cost, idempotency_key
    )
    values (
      v_receipt.branch_id, v_item.inventory_item_id, v_item.quantity_received,
      'purchase', 'purchase_receipt_item', v_item.id, v_item.unit_cost, v_key
    )
    on conflict (idempotency_key) do nothing
    returning id into v_movement_id;

    if v_movement_id is not null then
      insert into public.branch_inventory (branch_id, inventory_item_id, quantity_on_hand, average_cost)
      values (v_receipt.branch_id, v_item.inventory_item_id, v_item.quantity_received, v_item.unit_cost)
      on conflict (branch_id, inventory_item_id) do update
      set quantity_on_hand = branch_inventory.quantity_on_hand + excluded.quantity_on_hand,
          average_cost = case
            when branch_inventory.quantity_on_hand + excluded.quantity_on_hand > 0 then
              ((branch_inventory.quantity_on_hand * branch_inventory.average_cost) +
               (excluded.quantity_on_hand * excluded.average_cost)) /
              (branch_inventory.quantity_on_hand + excluded.quantity_on_hand)
            else excluded.average_cost
          end,
          updated_at = now();

      update public.inventory_items
      set last_cost = v_item.unit_cost,
          updated_at = now()
      where id = v_item.inventory_item_id;

      if coalesce(v_item.lot_number, '') <> '' or v_item.expires_at is not null then
        insert into public.inventory_lots (
          branch_id, inventory_item_id, lot_number, expires_at, quantity_on_hand, unit_cost
        )
        values (
          v_receipt.branch_id, v_item.inventory_item_id, coalesce(v_item.lot_number, ''),
          v_item.expires_at, v_item.quantity_received, v_item.unit_cost
        );
      end if;

      update public.purchase_order_items
      set quantity_received = quantity_received + v_item.quantity_received
      where purchase_order_id = v_receipt.purchase_order_id
        and inventory_item_id = v_item.inventory_item_id;
    end if;
  end loop;

  update public.purchase_orders po
  set status = case
    when not exists (
      select 1 from public.purchase_order_items poi
      where poi.purchase_order_id = po.id
        and poi.quantity_received < poi.quantity_ordered
    ) then 'received'
    when exists (
      select 1 from public.purchase_order_items poi
      where poi.purchase_order_id = po.id
        and poi.quantity_received > 0
    ) then 'partially_received'
    else po.status
  end,
  updated_at = now()
  where po.id = (select purchase_order_id from public.purchase_receipts where id = p_receipt_id);

  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    v_receipt.organization_id, v_receipt.branch_id, auth.uid(), 'receive_purchase_receipt', 'purchase_receipt', p_receipt_id,
    jsonb_build_object('receipt_number', v_receipt.receipt_number)
  );
end;
$$;

grant execute on function public.post_paid_order_inventory(uuid) to authenticated;
grant execute on function public.receive_purchase_receipt(uuid) to authenticated;

create or replace function public.create_purchase_order(
  p_branch_id uuid,
  p_supplier_id uuid,
  p_order_number text,
  p_items jsonb,
  p_expected_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid := gen_random_uuid();
  v_organization_id uuid;
  v_item jsonb;
  v_quantity numeric;
  v_unit_cost numeric;
  v_subtotal numeric := 0;
begin
  if auth.uid() is null or not public.has_branch_role(p_branch_id, 'manager') then
    raise exception 'branch_access_denied';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'purchase_order_items_required';
  end if;

  select organization_id into v_organization_id
  from public.branches
  where id = p_branch_id and active;
  if v_organization_id is null then
    raise exception 'branch_not_found';
  end if;

  insert into public.purchase_orders (
    id, organization_id, branch_id, supplier_id, order_number,
    status, expected_at, created_by
  )
  values (v_order_id, v_organization_id, p_branch_id, p_supplier_id, p_order_number, 'submitted', p_expected_at, auth.uid());

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_quantity := (v_item->>'quantity_ordered')::numeric;
    v_unit_cost := (v_item->>'unit_cost')::numeric;
    if (v_item->>'inventory_item_id') is null or v_quantity is null or v_quantity <= 0 or v_unit_cost is null or v_unit_cost < 0 then
      raise exception 'invalid_purchase_order_item';
    end if;
    if not exists (select 1 from public.inventory_items where id = (v_item->>'inventory_item_id')::uuid and organization_id = v_organization_id and active) then
      raise exception 'inventory_item_not_available';
    end if;

    insert into public.purchase_order_items (purchase_order_id, inventory_item_id, quantity_ordered, unit_cost)
    values (v_order_id, (v_item->>'inventory_item_id')::uuid, v_quantity, v_unit_cost);
    v_subtotal := v_subtotal + (v_quantity * v_unit_cost);
  end loop;

  update public.purchase_orders
  set subtotal = round(v_subtotal, 2), grand_total = round(v_subtotal, 2), updated_at = now()
  where id = v_order_id;

  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_organization_id, p_branch_id, auth.uid(), 'create_purchase_order', 'purchase_order', v_order_id, jsonb_build_object('order_number', p_order_number));
  return v_order_id;
end;
$$;

create or replace function public.create_purchase_receipt(
  p_purchase_order_id uuid,
  p_receipt_number text,
  p_invoice_number text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_receipt_id uuid := gen_random_uuid();
  v_po record;
  v_item jsonb;
  v_po_item record;
  v_quantity numeric;
  v_unit_cost numeric;
  v_subtotal numeric := 0;
begin
  select id, organization_id, branch_id, supplier_id into v_po
  from public.purchase_orders
  where id = p_purchase_order_id;
  if not found then
    raise exception 'purchase_order_not_found';
  end if;
  if auth.uid() is null or not public.has_branch_role(v_po.branch_id, 'manager') then
    raise exception 'branch_access_denied';
  end if;
  if v_po.status not in ('approved', 'partially_received') then
    raise exception 'purchase_order_not_approved';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'purchase_receipt_items_required';
  end if;

  insert into public.purchase_receipts (
    id, purchase_order_id, organization_id, branch_id, supplier_id,
    receipt_number, invoice_number, created_by
  )
  values (v_receipt_id, p_purchase_order_id, v_po.organization_id, v_po.branch_id, v_po.supplier_id, p_receipt_number, coalesce(p_invoice_number, ''), auth.uid());

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_quantity := (v_item->>'quantity_received')::numeric;
    v_unit_cost := (v_item->>'unit_cost')::numeric;
    if (v_item->>'inventory_item_id') is null or v_quantity is null or v_quantity <= 0 or v_unit_cost is null or v_unit_cost < 0 then
      raise exception 'invalid_purchase_receipt_item';
    end if;
    select quantity_ordered, quantity_received into v_po_item
    from public.purchase_order_items
    where purchase_order_id = p_purchase_order_id
      and inventory_item_id = (v_item->>'inventory_item_id')::uuid
    for update;
    if not found or v_quantity > (v_po_item.quantity_ordered - v_po_item.quantity_received) then
      raise exception 'purchase_receipt_quantity_exceeds_order';
    end if;
    insert into public.purchase_receipt_items (purchase_receipt_id, inventory_item_id, quantity_received, unit_cost, lot_number, expires_at)
    values (v_receipt_id, (v_item->>'inventory_item_id')::uuid, v_quantity, v_unit_cost, coalesce(v_item->>'lot_number', ''), nullif(v_item->>'expires_at', '')::date);
    v_subtotal := v_subtotal + (v_quantity * v_unit_cost);
  end loop;

  update public.purchase_receipts
  set subtotal = round(v_subtotal, 2), grand_total = round(v_subtotal, 2)
  where id = v_receipt_id;
  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_po.organization_id, v_po.branch_id, auth.uid(), 'create_purchase_receipt', 'purchase_receipt', v_receipt_id, jsonb_build_object('receipt_number', p_receipt_number));
  return v_receipt_id;
end;
$$;

grant execute on function public.create_purchase_order(uuid, uuid, text, jsonb, timestamptz) to authenticated;
grant execute on function public.create_purchase_receipt(uuid, text, text, jsonb) to authenticated;

create or replace function public.approve_purchase_order(p_purchase_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_po record;
begin
  select id, organization_id, branch_id, status into v_po
  from public.purchase_orders
  where id = p_purchase_order_id
  for update;
  if not found then
    raise exception 'purchase_order_not_found';
  end if;
  if auth.uid() is null or not public.has_branch_role(v_po.branch_id, 'manager') then
    raise exception 'branch_access_denied';
  end if;
  if v_po.status <> 'submitted' then
    raise exception 'purchase_order_not_submitted';
  end if;

  update public.purchase_orders
  set status = 'approved', approved_by = auth.uid(), updated_at = now()
  where id = p_purchase_order_id;
  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_po.organization_id, v_po.branch_id, auth.uid(), 'approve_purchase_order', 'purchase_order', p_purchase_order_id, '{}'::jsonb);
end;
$$;

grant execute on function public.approve_purchase_order(uuid) to authenticated;
