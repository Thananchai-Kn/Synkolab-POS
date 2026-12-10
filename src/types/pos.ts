export type ServiceType = 'dine_in' | 'takeaway';
export type PaymentMethod = 'cash' | 'qr';

export interface ModifierOption {
  id: string;
  name_th: string;
  name_en: string;
  price_delta: number;
  sort_order: number;
}

export interface ModifierGroup {
  id: string;
  name_th: string;
  name_en: string;
  min_select: number;
  max_select: number;
  options: ModifierOption[];
}

export interface Product {
  id: string;
  sku: string;
  name_th: string;
  name_en: string;
  price: number;
  category: string;
  image_path?: string | null;
  modifierGroups?: ModifierGroup[];
}

export interface CartItem {
  clientItemId: string;
  product: Product;
  quantity: number;
  modifierIds: string[];
  notes: string;
}

export interface CreateOrderPayload {
  client_order_id: string;
  branch_id: string;
  terminal_id: string;
  service_type: ServiceType;
  items: Array<{
    product_id: string;
    quantity: number;
    modifier_ids: string[];
    notes: string;
  }>;
  payments: Array<{
    client_payment_id: string;
    method: PaymentMethod;
    amount: number;
    status: 'confirmed' | 'pending';
  }>;
}
