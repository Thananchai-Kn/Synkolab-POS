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
