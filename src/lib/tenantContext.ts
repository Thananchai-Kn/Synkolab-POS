import { supabase } from './supabase';
import type { TenantContext } from '../types/tenant';

export const LOCAL_TENANT_CONTEXT: TenantContext = {
  organizationId: '00000000-0000-0000-0000-000000000001',
  organizationName: 'SANIT Coffee & Bar',
  branchId: '00000000-0000-0000-0000-000000000101',
  branchName: 'SANIT Coffee & Bar - Main',
  terminalId: '00000000-0000-0000-0000-000000000201',
  terminalName: 'Staff POS 01',
  customerTerminalId: '00000000-0000-0000-0000-000000000202',
  role: 'owner',
  locale: 'th',
};

const BRANCH_KEY = 'synkolab-pos-selected-branch-v1';
const TERMINAL_KEY = 'synkolab-pos-selected-terminal-v1';

export async function loadTenantContext(): Promise<TenantContext> {
  if (!supabase) return LOCAL_TENANT_CONTEXT;
  const { data: profile, error: profileError } = await supabase.from('profiles').select('organization_id, display_name, locale').single();
  if (profileError || !profile) throw profileError ?? new Error('tenant_profile_not_found');
  const { data: organization } = await supabase.from('organizations').select('name').eq('id', profile.organization_id).maybeSingle();
  const { data: branches, error: branchError } = await supabase.from('branches').select('id, organization_id, name, code').eq('organization_id', profile.organization_id).eq('active', true).order('name');
  if (branchError || !branches?.length) throw branchError ?? new Error('tenant_branch_not_found');
  const { data: userData } = await supabase.auth.getUser();
  const { data: memberships } = userData.user ? await supabase.from('branch_members').select('branch_id, role').eq('user_id', userData.user.id).eq('active', true) : { data: [] };
  const allowedBranches = branches.filter((item) => memberships?.some((membership) => membership.branch_id === item.id));
  if (!allowedBranches.length) throw new Error('tenant_membership_not_found');
  const preferredBranch = typeof window === 'undefined' ? '' : window.localStorage.getItem(BRANCH_KEY);
  const branch = allowedBranches.find((item) => item.id === preferredBranch) ?? allowedBranches[0];
  const { data: terminals, error: terminalError } = await supabase.from('terminals').select('id, name, device_type').eq('branch_id', branch.id).eq('active', true).order('name');
  if (terminalError || !terminals?.length) throw terminalError ?? new Error('tenant_terminal_not_found');
  const preferredTerminal = typeof window === 'undefined' ? '' : window.localStorage.getItem(TERMINAL_KEY);
  const staffTerminal = terminals.find((item) => item.id === preferredTerminal && item.device_type !== 'customer_display') ?? terminals.find((item) => item.device_type !== 'customer_display') ?? terminals[0];
  const customerTerminal = terminals.find((item) => item.device_type === 'customer_display') ?? staffTerminal;
  window.localStorage.setItem(BRANCH_KEY, branch.id);
  window.localStorage.setItem(TERMINAL_KEY, staffTerminal.id);
  return {
    organizationId: profile.organization_id,
    organizationName: organization?.name ?? branch.name,
    branchId: branch.id,
    branchName: branch.name,
    terminalId: staffTerminal.id,
    terminalName: staffTerminal.name,
    customerTerminalId: customerTerminal.id,
    role: memberships?.find((membership) => membership.branch_id === branch.id)?.role ?? 'member',
    locale: profile.locale === 'en' ? 'en' : 'th',
  };
}

export async function bootstrapOrganization(input: { organizationName: string; organizationSlug: string; branchCode: string; branchName: string; terminalCode: string; terminalName: string }): Promise<void> {
  if (!supabase) throw new Error('backend_not_configured');
  const { error } = await supabase.rpc('bootstrap_organization', {
    p_organization_name: input.organizationName,
    p_organization_slug: input.organizationSlug,
    p_branch_code: input.branchCode,
    p_branch_name: input.branchName,
    p_terminal_code: input.terminalCode,
    p_terminal_name: input.terminalName,
  });
  if (error) throw error;
}
