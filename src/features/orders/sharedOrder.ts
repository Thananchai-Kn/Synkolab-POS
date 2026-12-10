import { useCallback, useEffect, useRef, useState } from 'react';
import type { CartItem, ServiceType } from '../../types/pos';

const STORAGE_KEY = 'synkolab-pos-shared-order-v1';
const CHANNEL_NAME = 'synkolab-pos-order-v1';

export interface SharedOrder {
  cart: CartItem[];
  serviceType: ServiceType;
}

type OrderUpdater = SharedOrder | ((current: SharedOrder) => SharedOrder);

const emptyOrder: SharedOrder = { cart: [], serviceType: 'dine_in' };

function readStoredOrder(): SharedOrder {
  if (typeof window === 'undefined') return emptyOrder;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyOrder;
    const parsed = JSON.parse(raw) as Partial<SharedOrder>;
    return {
      cart: Array.isArray(parsed.cart) ? parsed.cart as CartItem[] : [],
      serviceType: parsed.serviceType === 'takeaway' ? 'takeaway' : 'dine_in',
    };
  } catch {
    return emptyOrder;
  }
}

export function useSharedOrder() {
  const [order, setOrder] = useState<SharedOrder>(readStoredOrder);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const sourceId = useRef(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Math.random()));

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try { setOrder(JSON.parse(event.newValue) as SharedOrder); } catch { /* ignore malformed local state */ }
    };
    window.addEventListener('storage', onStorage);
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current = channel;
      channel.onmessage = (event: MessageEvent<{ sourceId: string; order: SharedOrder }>) => {
        if (event.data?.sourceId !== sourceId.current && event.data?.order) setOrder(event.data.order);
      };
    }
    return () => {
      window.removeEventListener('storage', onStorage);
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, []);

  const publish = useCallback((next: SharedOrder) => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    channelRef.current?.postMessage({ sourceId: sourceId.current, order: next });
  }, []);

  const updateOrder = useCallback((updater: OrderUpdater) => {
    setOrder((current) => {
      const next = typeof updater === 'function' ? updater(current) : updater;
      publish(next);
      return next;
    });
  }, [publish]);

  const updateCart = useCallback((updater: CartItem[] | ((current: CartItem[]) => CartItem[])) => {
    updateOrder((current) => ({
      ...current,
      cart: typeof updater === 'function' ? updater(current.cart) : updater,
    }));
  }, [updateOrder]);

  const setServiceType = useCallback((serviceType: ServiceType) => {
    updateOrder((current) => ({ ...current, serviceType }));
  }, [updateOrder]);

  const clearOrder = useCallback(() => updateOrder({ ...emptyOrder }), [updateOrder]);
  const replaceOrder = useCallback((next: SharedOrder) => setOrder(next), []);

  return { order, updateCart, setServiceType, clearOrder, replaceOrder };
}
