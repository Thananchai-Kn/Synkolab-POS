import { openDB, type DBSchema } from 'idb';
import type { CreateOrderPayload } from '../types/pos';

interface PosDatabase extends DBSchema {
  pending_orders: {
    key: string;
    value: { clientOrderId: string; payload: CreateOrderPayload; queuedAt: string };
    indexes: { 'by-queued-at': string };
  };
}

const dbPromise = openDB<PosDatabase>('synkolab-pos-v1', 1, {
  upgrade(db) {
    const store = db.createObjectStore('pending_orders', { keyPath: 'clientOrderId' });
    store.createIndex('by-queued-at', 'queuedAt');
  },
});

export async function queueOrder(payload: CreateOrderPayload): Promise<void> {
  const db = await dbPromise;
  await db.put('pending_orders', {
    clientOrderId: payload.client_order_id,
    payload,
    queuedAt: new Date().toISOString(),
  });
}

export async function pendingOrders(): Promise<Array<{ clientOrderId: string; payload: CreateOrderPayload; queuedAt: string }>> {
  const db = await dbPromise;
  return db.getAllFromIndex('pending_orders', 'by-queued-at');
}

export async function removeQueuedOrder(clientOrderId: string): Promise<void> {
  const db = await dbPromise;
  await db.delete('pending_orders', clientOrderId);
}
