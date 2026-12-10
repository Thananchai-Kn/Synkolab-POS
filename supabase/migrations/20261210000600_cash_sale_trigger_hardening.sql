-- Cash sale movements are created only after an order is paid and are
-- duplicate-safe under concurrent payment/order retries.

create unique index if not exists cash_sale_reference_unique
  on public.cash_movements (cash_session_id, reference_id)
  where movement_type = 'sale' and reference_id is not null;

create or replace function public.record_cash_payment_movement(p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment record;
  v_order record;
  v_session record;
  v_inserted uuid;
begin
  select * into v_payment from public.payments where id = p_payment_id;
  if not found or v_payment.method <> 'cash' or v_payment.status <> 'confirmed' then return; end if;

  select id, branch_id, terminal_id, status into v_order
  from public.orders where id = v_payment.order_id;
  if not found or v_order.status <> 'paid' then return; end if;

  select id, branch_id into v_session
  from public.cash_sessions
  where terminal_id = v_order.terminal_id and status = 'open'
  order by opened_at desc limit 1;
  if not found then return new; end if;

  insert into public.cash_movements (cash_session_id, branch_id, movement_type, amount, direction, reference_id, note, created_by)
  values (v_session.id, v_session.branch_id, 'sale', v_payment.amount, 'in', v_payment.id, 'รายรับจาก POS', auth.uid())
  on conflict (cash_session_id, reference_id) where movement_type = 'sale' and reference_id is not null do nothing
  returning id into v_inserted;

  if v_inserted is not null then
    update public.cash_sessions set expected_cash = expected_cash + v_payment.amount where id = v_session.id;
  end if;
end;
$$;

create or replace function public.record_confirmed_cash_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and old.status = 'confirmed' then return new; end if;
  perform public.record_cash_payment_movement(new.id);
  return new;
end;
$$;

create or replace function public.record_paid_order_cash()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment record;
begin
  if new.status <> 'paid' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'paid' then return new; end if;
  for v_payment in
    select id from public.payments
    where order_id = new.id and method = 'cash' and status = 'confirmed'
  loop
    perform public.record_cash_payment_movement(v_payment.id);
  end loop;
  return new;
end;
$$;

drop trigger if exists orders_record_paid_cash on public.orders;
create trigger orders_record_paid_cash
after insert or update of status on public.orders
for each row execute function public.record_paid_order_cash();

