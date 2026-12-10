export type StoreOperationsTab = 'dashboard' | 'products' | 'ingredients' | 'purchases' | 'inventory' | 'expenses' | 'reports';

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

export interface OperationsSummary {
  grossSales: number;
  costOfGoods: number;
  expenses: number;
  grossProfit: number;
  lowStockCount: number;
  openPurchaseOrders: number;
}
