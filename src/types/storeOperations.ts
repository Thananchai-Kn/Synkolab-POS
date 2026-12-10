export type StoreOperationsTab = 'dashboard' | 'products' | 'ingredients' | 'suppliers' | 'purchases' | 'inventory' | 'expenses' | 'cash' | 'reports';

export interface CashSession {
  id: string;
  branch_id: string;
  terminal_id: string;
  opening_cash: number;
  expected_cash: number;
  closing_cash: number | null;
  difference: number | null;
  status: 'open' | 'closed' | 'voided';
  opened_at: string;
}

export interface CashMovement {
  id: string;
  movement_type: string;
  amount: number;
  direction: 'in' | 'out';
  reference_id?: string | null;
  note: string;
  created_at: string;
}

export interface InventoryStatus {
  branch_id: string;
  branch_name: string;
  inventory_item_id: string;
  sku: string;
  name_th: string;
  name_en: string;
  base_unit: string;
  quantity_on_hand: number;
  quantity_reserved: number;
  reorder_point: number;
  average_cost: number;
  low_stock: boolean;
}

export interface PurchaseOrderSummary {
  id: string;
  order_number: string;
  supplier_name: string;
  status: string;
  ordered_at: string;
  grand_total: number;
}

export interface ExpenseSummary {
  id: string;
  expense_number: string;
  description: string;
  expense_date: string;
  amount: number;
  status: string;
  payment_method: string;
}

export interface ExpenseCategorySummary {
  id: string;
  name_th: string;
  name_en: string;
}

export interface CategorySummary {
  id: string;
  name_th: string;
  name_en: string;
}

export interface OperationsSummary {
  grossSales: number;
  costOfGoods: number;
  expenses: number;
  grossProfit: number;
  lowStockCount: number;
  openPurchaseOrders: number;
}

export interface SupplierSummary {
  id: string;
  code: string;
  name: string;
  contact_name: string;
  phone: string;
  email: string;
  active: boolean;
}

export interface ProductSummary {
  id: string;
  sku: string;
  name_th: string;
  name_en: string;
  category_id: string | null;
  active: boolean;
}
