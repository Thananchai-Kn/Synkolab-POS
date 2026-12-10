-- Synkolab POS v1.0 cash sessions and reconciliation.
-- Cash movements are branch/terminal scoped and sale movements are duplicate-safe.

create unique index if not exists cash_sessions_one_open_per_terminal
  on public.cash_sessions (terminal_id)
  where status = 'open';

create or replace function public.open_cash_session(
  p_branch_id uuid,
  p_terminal_id uuid,
  p_opening_cash numeric
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_id uuid;
begin
  if auth.uid() is null or not public.has_branch_role(p_branch_id, 'cashier') then
    raise exception 'branch_access_denied';
  end if;
  if p_opening_cash < 0 then
    raise exception 'invalid_opening_cash';
  end if;
  if not exists (select 1 from public.terminals where id = p_terminal_id and branch_id = p_branch_id and active) then
    raise exception 'terminal_branch_mismatch';
  end if;
  if exists (select 1 from public.cash_sessions where terminal_id = p_terminal_id and status = 'open') then
    raise exception 'cash_session_already_open';
  end if;

  insert into public.cash_sessions (branch_id, terminal_id, opened_by, opening_cash, expected_cash)
  values (p_branch_id, p_terminal_id, auth.uid(), p_opening_cash, p_opening_cash)
  returning id into v_session_id;

  insert into public.cash_movements (cash_session_id, branch_id, movement_type, amount, direction, note, created_by)
  values (v_session_id, p_branch_id, 'float', p_opening_cash, 'in', 'เงินสดเริ่มกะ', auth.uid());

  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  select b.organization_id, p_branch_id, auth.uid(), 'open_cash_session', 'cash_session', v_session_id,
         jsonb_build_object('opening_cash', p_opening_cash, 'terminal_id', p_terminal_id)
  from public.branches b where b.id = p_branch_id;
  return v_session_id;
end;
$$;

create or replace function public.record_cash_movement(
  p_cash_session_id uuid,
  p_movement_type text,
  p_amount numeric,
  p_direction text,
  p_note text default '',
  p_reference_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session record;
  v_movement_id uuid;
begin
  select * into v_session from public.cash_sessions where id = p_cash_session_id for update;
  if not found or v_session.status <> 'open' then raise exception 'cash_session_not_open'; end if;
  if auth.uid() is null or not public.has_branch_role(v_session.branch_id, 'cashier') then raise exception 'branch_access_denied'; end if;
  if p_amount <= 0 or p_direction not in ('in', 'out') or p_movement_type not in ('float', 'sale', 'expense', 'withdrawal', 'adjustment') then raise exception 'invalid_cash_movement'; end if;

  insert into public.cash_movements (cash_session_id, branch_id, movement_type, amount, direction, reference_id, note, created_by)
  values (p_cash_session_id, v_session.branch_id, p_movement_type, p_amount, p_direction, p_reference_id, coalesce(p_note, ''), auth.uid())
  returning id into v_movement_id;

  update public.cash_sessions
  set expected_cash = expected_cash + case when p_direction = 'in' then p_amount else -p_amount end
  where id = p_cash_session_id;
  return v_movement_id;
end;
$$;

create or replace function public.close_cash_session(
  p_cash_session_id uuid,
  p_closing_cash numeric,
  p_note text default ''
)
returns table (expected_cash numeric, closing_cash numeric, difference numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session record;
  v_expected numeric(12,2);
begin
  select * into v_session from public.cash_sessions where id = p_cash_session_id for update;
  if not found or v_session.status <> 'open' then raise exception 'cash_session_not_open'; end if;
  if auth.uid() is null or not public.has_branch_role(v_session.branch_id, 'cashier') then raise exception 'branch_access_denied'; end if;
  if p_closing_cash < 0 then raise exception 'invalid_closing_cash'; end if;

  -- The opening float is already recorded as a cash movement. Recomputing from
  -- movements only avoids counting the opening cash twice.
  select round(coalesce(sum(case when direction = 'in' then amount else -amount end), 0), 2)
    into v_expected
  from public.cash_movements where cash_session_id = p_cash_session_id;

  update public.cash_sessions
  set expected_cash = v_expected, closing_cash = p_closing_cash,
      difference = round(p_closing_cash - v_expected, 2), status = 'closed',
      closed_by = auth.uid(), closed_at = now()
  where id = p_cash_session_id;

  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  select b.organization_id, v_session.branch_id, auth.uid(), 'close_cash_session', 'cash_session', p_cash_session_id,
         jsonb_build_object('expected_cash', v_expected, 'closing_cash', p_closing_cash, 'difference', round(p_closing_cash - v_expected, 2), 'note', coalesce(p_note, ''))
  from public.branches b where b.id = v_session.branch_id;

  return query select v_expected, p_closing_cash, round(p_closing_cash - v_expected, 2);
end;
$$;

create or replace function public.record_confirmed_cash_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_session record;
begin
  if new.method <> 'cash' or new.status <> 'confirmed' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'confirmed' then return new; end if;
  select branch_id, terminal_id into v_order from public.orders where id = new.order_id;
  select id, branch_id into v_session from public.cash_sessions where terminal_id = v_order.terminal_id and status = 'open' order by opened_at desc limit 1;
  if not found then return new; end if;
  if not exists (select 1 from public.cash_movements where cash_session_id = v_session.id and movement_type = 'sale' and reference_id = new.id) then
    insert into public.cash_movements (cash_session_id, branch_id, movement_type, amount, direction, reference_id, note, created_by)
    values (v_session.id, v_session.branch_id, 'sale', new.amount, 'in', new.id, 'รายรับจาก POS', auth.uid());
    update public.cash_sessions set expected_cash = expected_cash + new.amount where id = v_session.id;
  end if;
  return new;
end;
$$;

drop trigger if exists payments_record_confirmed_cash on public.payments;
create trigger payments_record_confirmed_cash
after insert or update of status on public.payments
for each row execute function public.record_confirmed_cash_payment();
