-- Tenant onboarding and branch-scoped discovery for installations sold to
-- organizations other than SANIT Coffee & Bar.

drop policy if exists branches_access on public.branches;
create policy branches_access on public.branches
  for select using (exists (
    select 1 from public.branch_members bm
    where bm.branch_id = branches.id and bm.user_id = auth.uid() and bm.active
  ));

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

  insert into public.organizations (name, slug) values (trim(p_organization_name), lower(trim(p_organization_slug))) returning id into v_organization_id;
  insert into public.branches (organization_id, code, name) values (v_organization_id, upper(trim(p_branch_code)), trim(p_branch_name)) returning id into v_branch_id;
  insert into public.terminals (branch_id, code, name, device_type) values (v_branch_id, upper(trim(p_terminal_code)), trim(p_terminal_name), 'android_tablet') returning id into v_terminal_id;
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
  values (v_organization_id, v_branch_id, auth.uid(), 'bootstrap_organization', 'organization', v_organization_id, jsonb_build_object('terminal_id', v_terminal_id));
  return query select v_organization_id, v_branch_id, v_terminal_id;
end;
$$;

revoke all on function public.bootstrap_organization(text, text, text, text, text, text) from public;
grant execute on function public.bootstrap_organization(text, text, text, text, text, text) to authenticated;
