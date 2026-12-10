import { supabase } from '../../lib/supabase';
import type { SharedOrder } from './sharedOrder';

export async function loadActiveOrder(branchId: string, terminalId: string): Promise<SharedOrder | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('active_order_drafts').select('cart, service_type').eq('branch_id', branchId).eq('terminal_id', terminalId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { cart: Array.isArray(data.cart) ? data.cart as SharedOrder['cart'] : [], serviceType: data.service_type === 'takeaway' ? 'takeaway' : 'dine_in' };
}

export async function saveActiveOrder(branchId: string, terminalId: string, order: SharedOrder): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('save_active_order', { p_branch_id: branchId, p_terminal_id: terminalId, p_service_type: order.serviceType, p_cart: order.cart });
  if (error) throw error;
}

export async function clearActiveOrder(branchId: string, terminalId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('clear_active_order', { p_branch_id: branchId, p_terminal_id: terminalId });
  if (error) throw error;
}

export function subscribeToActiveOrder(branchId: string, terminalId: string, onChange: (order: SharedOrder | null) => void): (() => void) | null {
  if (!supabase) return null;
  const channel = supabase.channel(`active-order-${branchId}-${terminalId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'active_order_drafts', filter: `terminal_id=eq.${terminalId}` }, (payload) => {
      if (payload.eventType === 'DELETE') return onChange(null);
      const row = payload.new as { cart?: unknown; service_type?: string };
      onChange({ cart: Array.isArray(row.cart) ? row.cart as SharedOrder['cart'] : [], serviceType: row.service_type === 'takeaway' ? 'takeaway' : 'dine_in' });
    })
    .subscribe();
  return () => { void supabase?.removeChannel(channel); };
}
