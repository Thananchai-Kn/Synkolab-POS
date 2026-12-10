import { supabase } from '../../lib/supabase';
import type { ExpenseSummary, InventoryStatus, OperationsSummary, PurchaseOrderSummary } from '../../types/storeOperations';

const emptySummary: OperationsSummary = {
  grossSales: 0,
  costOfGoods: 0,
  expenses: 0,
  grossProfit: 0,
  lowStockCount: 0,
  openPurchaseOrders: 0,
};

export async function loadInventoryStatus(branchId: string): Promise<InventoryStatus[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('v_inventory_status').select('*').eq('branch_id', branchId).order('name_th');
  if (error) throw error;
  return (data ?? []) as InventoryStatus[];
}

export async function loadPurchaseOrders(branchId: string): Promise<PurchaseOrderSummary[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('purchase_orders')
    .select('id, order_number, status, ordered_at, grand_total, suppliers(name)')
    .eq('branch_id', branchId)
    .order('ordered_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    order_number: row.order_number,
    supplier_name: (row.suppliers as { name?: string } | null)?.name ?? 'ไม่ระบุ Supplier',
    status: row.status,
    ordered_at: row.ordered_at,
    grand_total: Number(row.grand_total),
  }));
}

export async function loadExpenses(branchId: string): Promise<ExpenseSummary[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('expenses')
    .select('id, expense_number, description, expense_date, amount, status, payment_method')
    .eq('branch_id', branchId)
    .order('expense_date', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => ({ ...row, amount: Number(row.amount) })) as ExpenseSummary[];
}

export async function loadOperationsSummary(branchId: string): Promise<OperationsSummary> {
  if (!supabase) return emptySummary;
  const [{ data: sales, error: salesError }, { data: expenses, error: expensesError }, { data: stock, error: stockError }, { data: purchases, error: purchasesError }] = await Promise.all([
    supabase.from('v_daily_sales').select('gross_sales, cost_of_goods').eq('branch_id', branchId),
    supabase.from('expenses').select('amount').eq('branch_id', branchId).eq('status', 'paid'),
    supabase.from('v_inventory_status').select('low_stock').eq('branch_id', branchId),
    supabase.from('purchase_orders').select('status').eq('branch_id', branchId).in('status', ['submitted', 'approved', 'partially_received']),
  ]);
  if (salesError) throw salesError;
  if (expensesError) throw expensesError;
  if (stockError) throw stockError;
  if (purchasesError) throw purchasesError;
  const grossSales = (sales ?? []).reduce((sum, row) => sum + Number(row.gross_sales), 0);
  const costOfGoods = (sales ?? []).reduce((sum, row) => sum + Number(row.cost_of_goods), 0);
  const expensesTotal = (expenses ?? []).reduce((sum, row) => sum + Number(row.amount), 0);
  return {
    grossSales,
    costOfGoods,
    expenses: expensesTotal,
    grossProfit: grossSales - costOfGoods - expensesTotal,
    lowStockCount: (stock ?? []).filter((row) => row.low_stock).length,
    openPurchaseOrders: (purchases ?? []).length,
  };
}

export async function createExpense(input: {
  organizationId: string;
  branchId: string;
  categoryId: string;
  expenseNumber: string;
  expenseDate: string;
  description: string;
  amount: number;
  paymentMethod: 'cash' | 'qr' | 'transfer' | 'card' | 'credit';
}): Promise<void> {
  if (!supabase) throw new Error('backend_not_configured');
  const { error } = await supabase.from('expenses').insert({
    organization_id: input.organizationId,
    branch_id: input.branchId,
    expense_category_id: input.categoryId,
    expense_number: input.expenseNumber,
    expense_date: input.expenseDate,
    description: input.description,
    amount: input.amount,
    payment_method: input.paymentMethod,
    status: 'draft',
  });
  if (error) throw error;
}

export async function createInventoryItem(input: {
  organizationId: string;
  branchId: string;
  sku: string;
  nameTh: string;
  nameEn: string;
  baseUnit: string;
  purchaseUnit: string;
  purchaseToBase: number;
  reorderPoint: number;
  reorderQuantity: number;
}): Promise<void> {
  if (!supabase) throw new Error('backend_not_configured');
  const { data, error } = await supabase.from('inventory_items').insert({
    organization_id: input.organizationId,
    sku: input.sku,
    name_th: input.nameTh,
    name_en: input.nameEn,
    unit: input.baseUnit,
    base_unit: input.baseUnit,
    purchase_unit: input.purchaseUnit,
    purchase_to_base: input.purchaseToBase,
    reorder_point: input.reorderPoint,
    reorder_quantity: input.reorderQuantity,
    active: true,
  }).select('id').single();
  if (error) throw error;
  const { error: branchError } = await supabase.from('branch_inventory').insert({
    branch_id: input.branchId,
    inventory_item_id: data.id,
    reorder_point: input.reorderPoint,
  });
  if (branchError) throw branchError;
}

export async function receivePurchaseReceipt(receiptId: string): Promise<void> {
  if (!supabase) throw new Error('backend_not_configured');
  const { error } = await supabase.rpc('receive_purchase_receipt', { p_receipt_id: receiptId });
  if (error) throw error;
}

export async function createPurchaseOrder(input: {
  branchId: string;
  supplierId: string;
  orderNumber: string;
  expectedAt?: string;
  items: Array<{ inventoryItemId: string; quantityOrdered: number; unitCost: number }>;
}): Promise<string> {
  if (!supabase) throw new Error('backend_not_configured');
  const { data, error } = await supabase.rpc('create_purchase_order', {
    p_branch_id: input.branchId,
    p_supplier_id: input.supplierId,
    p_order_number: input.orderNumber,
    p_expected_at: input.expectedAt ?? null,
    p_items: input.items.map((item) => ({ inventory_item_id: item.inventoryItemId, quantity_ordered: item.quantityOrdered, unit_cost: item.unitCost })),
  });
  if (error) throw error;
  return data as string;
}

export async function createPurchaseReceipt(input: {
  purchaseOrderId: string;
  receiptNumber: string;
  invoiceNumber?: string;
  items: Array<{ inventoryItemId: string; quantityReceived: number; unitCost: number; lotNumber?: string; expiresAt?: string }>;
}): Promise<string> {
  if (!supabase) throw new Error('backend_not_configured');
  const { data, error } = await supabase.rpc('create_purchase_receipt', {
    p_purchase_order_id: input.purchaseOrderId,
    p_receipt_number: input.receiptNumber,
    p_invoice_number: input.invoiceNumber ?? '',
    p_items: input.items.map((item) => ({ inventory_item_id: item.inventoryItemId, quantity_received: item.quantityReceived, unit_cost: item.unitCost, lot_number: item.lotNumber ?? '', expires_at: item.expiresAt ?? '' })),
  });
  if (error) throw error;
  return data as string;
}

export async function approvePurchaseOrder(purchaseOrderId: string): Promise<void> {
  if (!supabase) throw new Error('backend_not_configured');
  const { error } = await supabase.rpc('approve_purchase_order', { p_purchase_order_id: purchaseOrderId });
  if (error) throw error;
}

export async function loadPurchaseOrderItems(purchaseOrderId: string): Promise<Array<{ inventory_item_id: string; quantity_ordered: number; quantity_received: number; unit_cost: number }>> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('purchase_order_items').select('inventory_item_id, quantity_ordered, quantity_received, unit_cost').eq('purchase_order_id', purchaseOrderId).order('id');
  if (error) throw error;
  return (data ?? []).map((row) => ({ inventory_item_id: row.inventory_item_id, quantity_ordered: Number(row.quantity_ordered), quantity_received: Number(row.quantity_received), unit_cost: Number(row.unit_cost) }));
}
