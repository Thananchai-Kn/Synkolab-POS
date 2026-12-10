-- Provider-agnostic QR callback ledger.
-- Signature verification belongs in the provider Edge Function; this RPC
-- provides the idempotent database commit that the verified function calls.

create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  payment_id uuid references public.payments(id) on delete set null,
  payload_hash text not null default '',
  received_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);

alter table public.payment_webhook_events enable row level security;

create unique index if not exists payments_provider_reference_unique
  on public.payments (provider_reference)
  where provider_reference <> '';

create or replace function public.confirm_qr_payment(
  p_provider text,
  p_provider_event_id text,
  p_payment_id uuid,
  p_provider_reference text,
  p_payload_hash text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id uuid;
  v_payment record;
  v_order record;
begin
  if coalesce(trim(p_provider), '') = '' or coalesce(trim(p_provider_event_id), '') = ''
    or coalesce(trim(p_provider_reference), '') = '' then
    raise exception 'invalid_payment_webhook';
  end if;

  insert into public.payment_webhook_events (provider, provider_event_id, payment_id, payload_hash)
  values (trim(p_provider), trim(p_provider_event_id), p_payment_id, coalesce(p_payload_hash, ''))
  on conflict (provider, provider_event_id) do nothing
  returning id into v_event_id;
  if v_event_id is null then
    select payment_id into p_payment_id
    from public.payment_webhook_events
    where provider = trim(p_provider) and provider_event_id = trim(p_provider_event_id);
    return p_payment_id;
  end if;

  select p.id, p.order_id, p.method, p.status, p.amount
    into v_payment
  from public.payments p where p.id = p_payment_id for update;
  if not found or v_payment.method <> 'qr' then raise exception 'qr_payment_not_found'; end if;
  if v_payment.status not in ('pending', 'confirmed') then raise exception 'qr_payment_not_confirmable'; end if;

  update public.payments
  set status = 'confirmed', provider_reference = trim(p_provider_reference)
  where id = p_payment_id;

  select id, organization_id, branch_id, grand_total into v_order
  from public.orders where id = v_payment.order_id for update;
  if not found then raise exception 'order_not_found'; end if;

  update public.orders o
  set status = 'paid', updated_at = now()
  where o.id = v_order.id
    and o.status = 'open'
    and (select coalesce(sum(amount), 0) from public.payments where order_id = o.id and status = 'confirmed') >= o.grand_total;

  update public.payment_webhook_events
  set payment_id = p_payment_id
  where id = v_event_id;
  insert into public.audit_logs (organization_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_order.organization_id, v_order.branch_id, null, 'confirm_qr_payment', 'payment', p_payment_id,
    jsonb_build_object('provider', p_provider, 'provider_event_id', p_provider_event_id, 'provider_reference', p_provider_reference));
  return p_payment_id;
end;
$$;

revoke all on function public.confirm_qr_payment(text, text, uuid, text, text) from public;
grant execute on function public.confirm_qr_payment(text, text, uuid, text, text) to service_role;

