-- Prevent tenant reassignment and direct ledger mutation through table writes.

create or replace function public.protect_profile_tenant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'organization_id_immutable';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_tenant on public.profiles;
create trigger profiles_protect_tenant
before update on public.profiles
for each row execute function public.protect_profile_tenant();

drop policy if exists orders_manager_update on public.orders;
drop policy if exists payments_manager_update on public.payments;

