import { supabase } from '../../lib/supabase';
import { localApiRequest } from '../../lib/localApi';
import type { CashMovement, CashSession, CategorySummary, ExpenseCategorySummary, ExpenseSummary, InventoryStatus, OperationsSummary, ProductSummary, PurchaseOrderSummary, SupplierSummary } from '../../types/storeOperations';

const emptySummary: OperationsSummary = {
  grossSales: 0,
  costOfGoods: 0,
  expenses: 0,
  grossProfit: 0,
  lowStockCount: 0,
  openPurchaseOrders: 0,
};

export async function loadCashSession(branchId: string, terminalId: string): Promise<{ session: CashSession | null; movements: CashMovement[] }> {
  if (!supabase) return localApiRequest<{ session: CashSession | null; movements: CashMovement[] }>(`/cash-session?branch_id=${branchId}&terminal_id=${terminalId}`);
  const { data: session, error } = await supabase.from('cash_sessions').select('id, branch_id, terminal_id, opening_cash, expected_cash, closing_cash, difference, status, opened_at').eq('branch_id', branchId).eq('terminal_id', terminalId).eq('status', 'open').order('opened_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (!session) return { session: null, movements: [] };
  const { data: movements, error: movementError } = await supabase.from('cash_movements').select('id, movement_type, amount, direction, reference_id, note, created_at').eq('cash_session_id', session.id).order('created_at');
  if (movementError) throw movementError;
  return { session: session as CashSession, movements: (movements ?? []).map((row) => ({ ...row, amount: Number(row.amount) })) as CashMovement[] };
}

export async function openCashSession(input: { branchId: string; terminalId: string; openingCash: number }): Promise<string> {
  if (!supabase) { const result = await localApiRequest<{ id: string }>('/cash-sessions', { method: 'POST', body: JSON.stringify(input) }); return result.id; }
  const { data, error } = await supabase.rpc('open_cash_session', { p_branch_id: input.branchId, p_terminal_id: input.terminalId, p_opening_cash: input.openingCash });
  if (error) throw error;
  return data as string;
}

export async function recordCashMovement(input: { cashSessionId: string; movementType: 'expense' | 'withdrawal' | 'adjustment'; amount: number; direction: 'in' | 'out'; note?: string }): Promise<string> {
  if (!supabase) { const result = await localApiRequest<{ id: string }>(`/cash-sessions/${input.cashSessionId}/movements`, { method: 'POST', body: JSON.stringify(input) }); return result.id; }
  const { data, error } = await supabase.rpc('record_cash_movement', { p_cash_session_id: input.cashSessionId, p_movement_type: input.movementType, p_amount: input.amount, p_direction: input.direction, p_note: input.note ?? '' });
  if (error) throw error;
  return data as string;
}

export async function closeCashSession(input: { cashSessionId: string; closingCash: number; note?: string }): Promise<{ expectedCash: number; closingCash: number; difference: number }> {
  if (!supabase) return localApiRequest(`/cash-sessions/${input.cashSessionId}/close`, { method: 'POST', body: JSON.stringify(input) });
  const { data, error } = await supabase.rpc('close_cash_session', { p_cash_session_id: input.cashSessionId, p_closing_cash: input.closingCash, p_note: input.note ?? '' });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { expectedCash: Number(row.expected_cash), closingCash: Number(row.closing_cash), difference: Number(row.difference) };
}

export async function loadInventoryStatus(branchId: string): Promise<InventoryStatus[]> {
  if (!supabase) return localApiRequest<InventoryStatus[]>(`/inventory?branch_id=${branchId}`);
  const { data, error } = await supabase.from('v_inventory_status').select('*').eq('branch_id', branchId).order('name_th');
  if (error) throw error;
  return (data ?? []) as InventoryStatus[];
}

export async function loadPurchaseOrders(branchId: string): Promise<PurchaseOrderSummary[]> {
  if (!supabase) return localApiRequest<PurchaseOrderSummary[]>(`/purchases?branch_id=${branchId}`);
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
  if (!supabase) return localApiRequest<ExpenseSummary[]>(`/expenses?branch_id=${branchId}`);
  const { data, error } = await supabase
    .from('expenses')
    .select('id, expense_number, description, expense_date, amount, status, payment_method')
    .eq('branch_id', branchId)
    .order('expense_date', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => ({ ...row, amount: Number(row.amount) })) as ExpenseSummary[];
}

export async function loadExpenseCategories(organizationId: string): Promise<ExpenseCategorySummary[]> {
  if (!supabase) return localApiRequest<ExpenseCategorySummary[]>('/expense-categories');
  const { data, error } = await supabase.from('expense_categories').select('id, name_th, name_en').eq('organization_id', organizationId).eq('active', true).order('name_th');
  if (error) throw error;
  return (data ?? []) as ExpenseCategorySummary[];
}

export async function loadSuppliers(): Promise<SupplierSummary[]> {
  if (!supabase) return localApiRequest<SupplierSummary[]>('/suppliers');
  const { data, error } = await supabase.from('suppliers').select('id, code, name, contact_name, phone, email, active').order('name');
  if (error) throw error;
  return (data ?? []) as SupplierSummary[];
}

export async function loadProducts(): Promise<ProductSummary[]> {
  if (!supabase) return localApiRequest<ProductSummary[]>('/products');
  const { data, error } = await supabase.from('products').select('id, sku, name_th, name_en, category_id, active').order('sku');
  if (error) throw error;
  return (data ?? []) as ProductSummary[];
}

export async function loadCategories(organizationId: string): Promise<CategorySummary[]> {
  if (!supabase) return localApiRequest<CategorySummary[]>(`/categories?organization_id=${organizationId}`);
  const { data, error } = await supabase.from('categories').select('id, name_th, name_en').eq('organization_id', organizationId).eq('active', true).order('sort_order');
  if (error) throw error;
  return (data ?? []) as CategorySummary[];
}

export async function loadOperationsSummary(branchId: string): Promise<OperationsSummary> {
  if (!supabase) return localApiRequest<OperationsSummary>(`/summary?branch_id=${branchId}`);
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
  if (!supabase) { await localApiRequest('/expenses', { method: 'POST', body: JSON.stringify(input) }); return; }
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
  if (!supabase) { await localApiRequest('/inventory-items', { method: 'POST', body: JSON.stringify(input) }); return; }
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
  if (!supabase) { await localApiRequest(`/purchase-receipts/${receiptId}/receive`, { method: 'POST' }); return; }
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
  if (!supabase) { const result = await localApiRequest<{ id: string }>('/purchase-orders', { method: 'POST', body: JSON.stringify(input) }); return result.id; }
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
  if (!supabase) { const result = await localApiRequest<{ id: string }>('/purchase-receipts', { method: 'POST', body: JSON.stringify(input) }); return result.id; }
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
  if (!supabase) { await localApiRequest(`/purchase-orders/${purchaseOrderId}/approve`, { method: 'POST' }); return; }
  const { error } = await supabase.rpc('approve_purchase_order', { p_purchase_order_id: purchaseOrderId });
  if (error) throw error;
}

export async function loadPurchaseOrderItems(purchaseOrderId: string): Promise<Array<{ inventory_item_id: string; quantity_ordered: number; quantity_received: number; unit_cost: number }>> {
  if (!supabase) return localApiRequest(`/purchase-orders/${purchaseOrderId}/items`);
  const { data, error } = await supabase.from('purchase_order_items').select('inventory_item_id, quantity_ordered, quantity_received, unit_cost').eq('purchase_order_id', purchaseOrderId).order('id');
  if (error) throw error;
  return (data ?? []).map((row) => ({ inventory_item_id: row.inventory_item_id, quantity_ordered: Number(row.quantity_ordered), quantity_received: Number(row.quantity_received), unit_cost: Number(row.unit_cost) }));
}

export async function createSupplier(input: { organizationId: string; code: string; name: string; contactName?: string; phone?: string; email?: string }): Promise<string> {
  if (!supabase) { const result = await localApiRequest<{ id: string }>('/suppliers', { method: 'POST', body: JSON.stringify(input) }); return result.id; }
  const { data, error } = await supabase.rpc('create_supplier', { p_organization_id: input.organizationId, p_code: input.code, p_name: input.name, p_contact_name: input.contactName ?? '', p_phone: input.phone ?? '', p_email: input.email ?? '' });
  if (error) throw error;
  return data as string;
}

export async function createProduct(input: { organizationId: string; branchId: string; categoryId: string | null; sku: string; nameTh: string; nameEn?: string; price: number }): Promise<string> {
  if (!supabase) { const result = await localApiRequest<{ id: string }>('/products', { method: 'POST', body: JSON.stringify(input) }); return result.id; }
  const { data, error } = await supabase.rpc('create_product_with_price', { p_organization_id: input.organizationId, p_branch_id: input.branchId, p_category_id: input.categoryId, p_sku: input.sku, p_name_th: input.nameTh, p_name_en: input.nameEn ?? '', p_price: input.price });
  if (error) throw error;
  return data as string;
}

export async function saveRecipeVersion(input: { productId: string; branchId: string; yieldQuantity: number; wastePercent: number; lines: Array<{ inventoryItemId: string; quantity: number }> }): Promise<string> {
  if (!supabase) { const result = await localApiRequest<{ id: string }>('/recipes', { method: 'POST', body: JSON.stringify(input) }); return result.id; }
  const { data, error } = await supabase.rpc('save_recipe_version', { p_product_id: input.productId, p_branch_id: input.branchId, p_yield_quantity: input.yieldQuantity, p_waste_percent: input.wastePercent, p_lines: input.lines.map((line) => ({ inventory_item_id: line.inventoryItemId, quantity: line.quantity })) });
  if (error) throw error;
  return data as string;
}

export async function adjustInventory(input: { branchId: string; inventoryItemId: string; quantityDelta: number; reason: 'adjustment' | 'purchase' | 'void' | 'refund'; note?: string; idempotencyKey: string }): Promise<void> {
  if (!supabase) { await localApiRequest('/inventory-adjustments', { method: 'POST', body: JSON.stringify(input) }); return; }
  const { error } = await supabase.rpc('adjust_branch_inventory', { p_branch_id: input.branchId, p_inventory_item_id: input.inventoryItemId, p_quantity_delta: input.quantityDelta, p_reason: input.reason, p_note: input.note ?? '', p_idempotency_key: input.idempotencyKey });
  if (error) throw error;
}
