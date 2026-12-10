import { supabase } from '../../lib/supabase';
import { localApiRequest } from '../../lib/localApi';
import { pendingOrders, queueOrder, removeQueuedOrder } from '../../lib/offlineQueue';
import type { CreateOrderPayload } from '../../types/pos';

export type OrderWriteResult = { status: 'synced' | 'queued'; orderId?: string };

export async function createOrder(payload: CreateOrderPayload): Promise<OrderWriteResult> {
  if (!supabase || !navigator.onLine) {
    if (!supabase && navigator.onLine) {
      try {
        const result = await localApiRequest<{ id: string; status: 'synced' }>('/orders', { method: 'POST', body: JSON.stringify(payload) });
        return { status: 'synced', orderId: result.id };
      } catch { /* queue below when local DB is not running */ }
    }
    await queueOrder(payload);
    return { status: 'queued' };
  }

  const { data, error } = await supabase.rpc('create_order', {
    p_client_order_id: payload.client_order_id,
    p_branch_id: payload.branch_id,
    p_terminal_id: payload.terminal_id,
    p_service_type: payload.service_type,
    p_items: payload.items,
    p_payments: payload.payments,
  });
  if (error) {
    await queueOrder(payload);
    return { status: 'queued' };
  }
  return { status: 'synced', orderId: data as string };
}

export async function syncPendingOrders(): Promise<number> {
  if (!navigator.onLine) return 0;
  let synced = 0;
  for (const entry of await pendingOrders()) {
    let ok = false;
    if (supabase) {
      const { error } = await supabase.rpc('create_order', { p_client_order_id: entry.payload.client_order_id, p_branch_id: entry.payload.branch_id, p_terminal_id: entry.payload.terminal_id, p_service_type: entry.payload.service_type, p_items: entry.payload.items, p_payments: entry.payload.payments });
      ok = !error;
    } else {
      try { await localApiRequest('/orders', { method: 'POST', body: JSON.stringify(entry.payload) }); ok = true; } catch { ok = false; }
    }
    if (ok) {
      await removeQueuedOrder(entry.clientOrderId);
      synced += 1;
    }
  }
  return synced;
}

export function subscribeToBranch(branchId: string, onChange: () => void): (() => void) | null {
  const client = supabase;
  if (!client) return null;
  const channel = client.channel(`branch-${branchId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `branch_id=eq.${branchId}` }, onChange)
    .subscribe();
  return () => { void client.removeChannel(channel); };
}
