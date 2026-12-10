import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { signOut } from '../../lib/auth';
import { isBackendConfigured } from '../../lib/supabase';
import { adjustInventory, approvePurchaseOrder, closeCashSession, createExpense, createInventoryItem, createProduct, createPurchaseOrder, createPurchaseReceipt, createSupplier, loadCashSession, loadCategories, loadExpenseCategories, loadExpenses, loadInventoryStatus, loadOperationsSummary, loadPurchaseOrderItems, loadPurchaseOrders, loadProducts, loadSuppliers, openCashSession, receivePurchaseReceipt, recordCashMovement, saveRecipeVersion } from './storeOperationsRepository';
import type { CashMovement, CashSession, CategorySummary, ExpenseCategorySummary, ExpenseSummary, InventoryStatus, OperationsSummary, ProductSummary, PurchaseOrderSummary, StoreOperationsTab, SupplierSummary } from '../../types/storeOperations';
import type { TenantContext } from '../../types/tenant';

const BRANCH_ID = '00000000-0000-0000-0000-000000000101';
const TERMINAL_ID = '00000000-0000-0000-0000-000000000201';
const ORGANIZATION_ID = '00000000-0000-0000-0000-000000000001';
const EXPENSE_CATEGORY_ID = '00000000-0000-0000-0000-000000007003';
const money = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 2 });

const demoInventory: InventoryStatus[] = [
  { branch_id: BRANCH_ID, branch_name: 'SANIT Main', inventory_item_id: 'demo-1', sku: 'ING-COFFEE-001', name_th: 'เมล็ดกาแฟคั่วกลาง', name_en: 'Medium Roast Coffee Beans', base_unit: 'gram', quantity_on_hand: 12000, quantity_reserved: 0, reorder_point: 1000, average_cost: .85, low_stock: false },
  { branch_id: BRANCH_ID, branch_name: 'SANIT Main', inventory_item_id: 'demo-2', sku: 'ING-MILK-001', name_th: 'นมสด', name_en: 'Fresh Milk', base_unit: 'ml', quantity_on_hand: 1800, quantity_reserved: 0, reorder_point: 3000, average_cost: .045, low_stock: true },
  { branch_id: BRANCH_ID, branch_name: 'SANIT Main', inventory_item_id: 'demo-3', sku: 'ING-TEA-001', name_th: 'ชาไทยผง', name_en: 'Thai Tea Powder', base_unit: 'gram', quantity_on_hand: 4000, quantity_reserved: 0, reorder_point: 500, average_cost: .32, low_stock: false },
];
const demoPurchases: PurchaseOrderSummary[] = [{ id: 'demo-po-1', order_number: 'PO-20261210-001', supplier_name: 'SANIT Coffee Supply', status: 'approved', ordered_at: '2026-12-10T08:00:00Z', grand_total: 12500 }];
const demoExpenses: ExpenseSummary[] = [{ id: 'demo-exp-1', expense_number: 'EXP-20261210-001', description: 'ค่าน้ำแข็งและวัสดุสิ้นเปลือง', expense_date: '2026-12-10', amount: 850, status: 'paid', payment_method: 'cash' }];
const demoSummary: OperationsSummary = { grossSales: 18450, costOfGoods: 5120, expenses: 850, grossProfit: 12480, lowStockCount: 1, openPurchaseOrders: 1 };
const emptySummary: OperationsSummary = { grossSales: 0, costOfGoods: 0, expenses: 0, grossProfit: 0, lowStockCount: 0, openPurchaseOrders: 0 };

const tabs: Array<[StoreOperationsTab, string]> = [
  ['dashboard', 'ภาพรวม'], ['products', 'สินค้า / สูตร'], ['ingredients', 'วัตถุดิบ'], ['suppliers', 'Supplier'], ['purchases', 'จัดซื้อ'], ['inventory', 'สต็อก'], ['expenses', 'รายรับรายจ่าย'], ['cash', 'เงินสด / ปิดรอบ'], ['reports', 'รายงาน'],
];

export function StoreOperations({ context }: { context: TenantContext }) {
  const [tab, setTab] = useState<StoreOperationsTab>('dashboard');
  const [summary, setSummary] = useState(isBackendConfigured ? emptySummary : demoSummary);
  const [inventory, setInventory] = useState<InventoryStatus[]>(isBackendConfigured ? [] : demoInventory);
  const [purchases, setPurchases] = useState<PurchaseOrderSummary[]>(isBackendConfigured ? [] : demoPurchases);
  const [expenses, setExpenses] = useState<ExpenseSummary[]>(isBackendConfigured ? [] : demoExpenses);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategorySummary[]>(isBackendConfigured ? [] : [{ id: EXPENSE_CATEGORY_ID, name_th: 'ค่าใช้จ่ายทั่วไป', name_en: 'General Expenses' }]);
  const [suppliers, setSuppliers] = useState<SupplierSummary[]>([]);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(isBackendConfigured ? 'กำลังเชื่อมต่อข้อมูล Store Operations' : 'Local database · กำลังเชื่อมต่อ PostgreSQL / SQLite');

  async function refresh() {
    setLoading(true);
    try {
      const [nextSummary, nextInventory, nextPurchases, nextExpenses, nextSuppliers, nextProducts, nextExpenseCategories, nextCategories] = await Promise.all([
        loadOperationsSummary(context.branchId), loadInventoryStatus(context.branchId), loadPurchaseOrders(context.branchId), loadExpenses(context.branchId), loadSuppliers(), loadProducts(), loadExpenseCategories(context.organizationId), loadCategories(context.organizationId),
      ]);
      setSummary(nextSummary); setInventory(nextInventory); setPurchases(nextPurchases); setExpenses(nextExpenses); setSuppliers(nextSuppliers); setProducts(nextProducts); setExpenseCategories(nextExpenseCategories); setCategories(nextCategories); setNotice('ข้อมูลล่าสุดจากฐานข้อมูล POS');
    } catch { setNotice(isBackendConfigured ? 'โหลดข้อมูลร้านไม่สำเร็จ กรุณาตรวจสอบสิทธิ์และการเชื่อมต่อ' : 'ยังไม่พบ Local DB · ใช้ข้อมูลตัวอย่างชั่วคราว'); }
    finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, [context.branchId]);

  async function handleSignOut() { await signOut(); }

  return <main className="operations-shell">
    <header className="operations-topbar"><div><span className="brand-mark">SYNKOLAB</span><span className="brand-subtitle">{context.organizationName}</span><span className="eyebrow">STORE OPERATIONS / {context.branchName}</span><h1>ระบบจัดการร้าน</h1></div><div className="top-actions"><span className="backend-badge">{isBackendConfigured ? 'Supabase' : 'Local PostgreSQL / SQLite'}</span><button className="quiet-button" onClick={() => void refresh()} disabled={loading}>{loading ? 'กำลังโหลด' : 'รีเฟรช'}</button><button className="quiet-button" onClick={() => void handleSignOut()}>ออกจากระบบ</button></div></header>
    <div className="operations-layout"><nav className="operations-nav"><div className="operations-nav-title">STORE OPERATIONS</div>{tabs.map(([key, label]) => <button key={key} className={tab === key ? 'selected' : ''} onClick={() => setTab(key)}>{label}</button>)}<div className="operations-nav-note">{notice}</div></nav><section className="operations-content"><OperationsContent context={context} tab={tab} summary={summary} inventory={inventory} purchases={purchases} expenses={expenses} categories={categories} expenseCategories={expenseCategories} suppliers={suppliers} products={products} onCreated={refresh} /></section></div>
  </main>;
}

function OperationsContent({ context, tab, summary, inventory, purchases, expenses, categories, expenseCategories, suppliers, products, onCreated }: { context: TenantContext; tab: StoreOperationsTab; summary: OperationsSummary; inventory: InventoryStatus[]; purchases: PurchaseOrderSummary[]; expenses: ExpenseSummary[]; categories: CategorySummary[]; expenseCategories: ExpenseCategorySummary[]; suppliers: SupplierSummary[]; products: ProductSummary[]; onCreated: () => Promise<void> }) {
  if (tab === 'dashboard') return <><SectionTitle title="ภาพรวมร้าน" subtitle="สรุปยอดขาย ต้นทุน สต็อก และค่าใช้จ่ายจากฐานข้อมูล POS เดียวกัน" /><div className="operations-metrics"><Metric label="ยอดขาย" value={money.format(summary.grossSales)} /><Metric label="ต้นทุนสินค้า" value={money.format(summary.costOfGoods)} /><Metric label="ค่าใช้จ่าย" value={money.format(summary.expenses)} /><Metric label="กำไรขั้นต้น" value={money.format(summary.grossProfit)} /><Metric label="วัตถุดิบใกล้หมด" value={`${summary.lowStockCount} รายการ`} /><Metric label="ใบสั่งซื้อค้าง" value={`${summary.openPurchaseOrders} รายการ`} /></div><div className="operations-card"><h2>สิ่งที่ต้องดำเนินการ</h2><div className="operations-alerts"><span className={summary.lowStockCount ? 'alert warning' : 'alert'}>ตรวจสต็อกวัตถุดิบใกล้หมด {summary.lowStockCount} รายการ</span><span className={summary.openPurchaseOrders ? 'alert warning' : 'alert'}>มีใบสั่งซื้อรอรับสินค้า {summary.openPurchaseOrders} รายการ</span></div></div></>;
  if (tab === 'products') return <ProductsPanel context={context} categories={categories} products={products} inventory={inventory} onCreated={onCreated} />;
  if (tab === 'ingredients') return <IngredientPanel context={context} inventory={inventory} onCreated={onCreated} />;
  if (tab === 'suppliers') return <SupplierPanel context={context} suppliers={suppliers} onCreated={onCreated} />;
  if (tab === 'inventory') return <InventoryPanel context={context} inventory={inventory} onCreated={onCreated} />;
  if (tab === 'purchases') return <PurchasePanel context={context} purchases={purchases} inventory={inventory} suppliers={suppliers} onCreated={onCreated} />;
  if (tab === 'expenses') return <ExpensePanel context={context} categories={expenseCategories} expenses={expenses} onCreated={onCreated} />;
  if (tab === 'cash') return <CashPanel context={context} />;
  if (tab === 'reports') return <ReportsPanel summary={summary} />;
  return <ProductsPanel context={context} categories={categories} products={products} inventory={inventory} onCreated={onCreated} />;
}

function CashPanel({ context }: { context: TenantContext }) {
  const [session, setSession] = useState<CashSession | null>(null);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [openingCash, setOpeningCash] = useState('0');
  const [withdrawal, setWithdrawal] = useState('');
  const [note, setNote] = useState('');
  const [closingCash, setClosingCash] = useState('');
  const [message, setMessage] = useState('กำลังตรวจสอบรอบเงินสด');
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const result = await loadCashSession(context.branchId, context.terminalId);
    setSession(result.session); setMovements(result.movements); setMessage(result.session ? 'รอบเงินสดกำลังเปิด' : 'ยังไม่มีรอบเงินสดเปิด');
  }
  useEffect(() => { void refresh().catch(() => setMessage('โหลดรอบเงินสดไม่ได้')); }, []);
  async function open() { setBusy(true); try { await openCashSession({ branchId: context.branchId, terminalId: context.terminalId, openingCash: Number(openingCash) }); setMessage('เปิดรอบเงินสดแล้ว'); await refresh(); } catch { setMessage('เปิดรอบไม่ได้: อาจมีรอบเดิมเปิดอยู่หรือไม่มีสิทธิ์'); } finally { setBusy(false); } }
  async function addWithdrawal(event: FormEvent) { event.preventDefault(); if (!session || Number(withdrawal) <= 0) return; setBusy(true); try { await recordCashMovement({ cashSessionId: session.id, movementType: 'withdrawal', amount: Number(withdrawal), direction: 'out', note }); setWithdrawal(''); setNote(''); setMessage('บันทึกเงินสดถอนออกแล้ว'); await refresh(); } catch { setMessage('บันทึกเงินสดไม่สำเร็จ'); } finally { setBusy(false); } }
  async function close() { if (!session || closingCash === '' || Number(closingCash) < 0) return; setBusy(true); try { const result = await closeCashSession({ cashSessionId: session.id, closingCash: Number(closingCash) }); setMessage(`ปิดรอบแล้ว ยอดต่าง ${money.format(result.difference)}`); setSession(null); } catch { setMessage('ปิดรอบไม่ได้: ตรวจสอบยอดเงินจริงและสิทธิ์'); } finally { setBusy(false); } }
  return <><SectionTitle title="เงินสดและปิดรอบ" subtitle="เปิดเงินสดเริ่มกะ บันทึกเงินสดออก และกระทบยอดเงินจริงกับยอดระบบ" />{!session ? <div className="operations-two-column"><form className="operations-card operations-form" onSubmit={(event) => { event.preventDefault(); void open(); }}><h2>เปิดรอบเงินสด</h2><label>เงินสดเริ่มกะ<input type="number" min="0" step="0.01" value={openingCash} onChange={(event) => setOpeningCash(event.target.value)} /></label><button className="dark-button" disabled={busy}>{busy ? 'กำลังบันทึก' : 'เปิดรอบเงินสด'}</button></form><div className="operations-card"><h2>สถานะ</h2><p className="operations-empty-note">{message}</p></div></div> : <div className="operations-two-column"><div><div className="operations-card"><h2>รอบเงินสดปัจจุบัน</h2><div className="report-lines"><div><span>เงินสดเริ่มกะ</span><strong>{money.format(session.opening_cash)}</strong></div><div><span>ยอดคาดหวัง</span><strong>{money.format(session.expected_cash)}</strong></div></div><p className="form-message">{message}</p></div><form className="operations-card operations-form" onSubmit={(event) => void addWithdrawal(event)}><h2>บันทึกเงินสดถอนออก</h2><label>จำนวนเงิน<input type="number" min="0.01" step="0.01" value={withdrawal} onChange={(event) => setWithdrawal(event.target.value)} /></label><label>เหตุผล<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="เช่น ซื้อของด่วน" /></label><button className="secondary-button" disabled={busy}>บันทึกเงินสดออก</button></form></div><div className="operations-card"><h2>ปิดรอบเงินสด</h2><label className="operations-form">เงินสดที่นับได้<input type="number" min="0" step="0.01" value={closingCash} onChange={(event) => setClosingCash(event.target.value)} /></label><button className="dark-button" onClick={() => void close()} disabled={busy || closingCash === ''}>ปิดรอบและกระทบยอด</button><h2 style={{ marginTop: 24 }}>รายการเคลื่อนไหว</h2><table className="operations-table compact"><thead><tr><th>ประเภท</th><th>จำนวน</th><th>หมายเหตุ</th></tr></thead><tbody>{movements.map((movement) => <tr key={movement.id}><td>{movement.movement_type} · {movement.direction === 'in' ? 'เข้า' : 'ออก'}</td><td>{money.format(movement.amount)}</td><td>{movement.note || '-'}</td></tr>)}</tbody></table></div></div>}</>;
}

function SectionTitle({ title, subtitle }: { title: string; subtitle: string }) { return <div className="operations-heading"><div><span className="eyebrow">SANIT COFFEE & BAR</span><h2>{title}</h2></div><p>{subtitle}</p></div>; }
function Metric({ label, value }: { label: string; value: string }) { return <div className="operations-metric"><span>{label}</span><strong>{value}</strong></div>; }
function InventoryPanel({ context, inventory, onCreated }: { context: TenantContext; inventory: InventoryStatus[]; onCreated: () => Promise<void> }) { const [itemId, setItemId] = useState(inventory[0]?.inventory_item_id ?? ''); const [delta, setDelta] = useState(''); const [note, setNote] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false); async function submit(event: FormEvent) { event.preventDefault(); if (!itemId || !Number(delta)) return; setBusy(true); setMessage(''); try { await adjustInventory({ branchId: context.branchId, inventoryItemId: itemId, quantityDelta: Number(delta), reason: 'adjustment', note, idempotencyKey: `adjust-${Date.now()}` }); setDelta(''); setNote(''); setMessage('ปรับยอดสต็อกแล้ว'); await onCreated(); } catch { setMessage('ปรับยอดไม่ได้: ต้องเข้าสู่ระบบและมีสิทธิ์ Manager'); } finally { setBusy(false); } } return <><SectionTitle title="สต็อกคงเหลือ" subtitle="ตรวจนับและปรับยอดพร้อมบันทึกเหตุผลลง Stock Card" /><div className="operations-two-column"><form className="operations-card operations-form" onSubmit={submit}><h2>ปรับยอดสต็อก</h2><label>วัตถุดิบ<select value={itemId} onChange={(event) => setItemId(event.target.value)}>{inventory.map((item) => <option key={item.inventory_item_id} value={item.inventory_item_id}>{item.sku} · {item.name_th}</option>)}</select></label><label>จำนวนที่เปลี่ยนแปลง<input type="number" step="0.001" value={delta} onChange={(event) => setDelta(event.target.value)} placeholder="เช่น 5 หรือ -2" /></label><label>เหตุผล<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="เช่น ตรวจนับสิ้นวัน" /></label><button className="dark-button" disabled={busy}>{busy ? 'กำลังบันทึก' : 'บันทึกการปรับยอด'}</button>{message && <div className="form-message">{message}</div>}</form><div className="operations-card"><h2>Stock Card</h2><table className="operations-table"><thead><tr><th>SKU</th><th>รายการ</th><th>หน่วย</th><th>คงเหลือ</th><th>ต้นทุนเฉลี่ย</th><th>สถานะ</th></tr></thead><tbody>{inventory.map((item) => <tr key={item.inventory_item_id}><td>{item.sku}</td><td>{item.name_th}<small>{item.name_en}</small></td><td>{item.base_unit}</td><td>{item.quantity_on_hand.toLocaleString('th-TH')}</td><td>{money.format(item.average_cost)}</td><td><span className={item.low_stock ? 'status-tag warning' : 'status-tag'}>{item.low_stock ? 'ใกล้หมด' : 'ปกติ'}</span></td></tr>)}</tbody></table></div></div></>; }
function IngredientPanel({ context, inventory, onCreated }: { context: TenantContext; inventory: InventoryStatus[]; onCreated: () => Promise<void> }) {
  const [form, setForm] = useState({ sku: '', nameTh: '', nameEn: '', baseUnit: 'gram', purchaseUnit: 'bag', purchaseToBase: '1', reorderPoint: '0', reorderQuantity: '0' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.sku || !form.nameTh || Number(form.purchaseToBase) <= 0) return;
    setBusy(true); setMessage('');
    try {
      await createInventoryItem({ organizationId: context.organizationId, branchId: context.branchId, sku: form.sku, nameTh: form.nameTh, nameEn: form.nameEn, baseUnit: form.baseUnit, purchaseUnit: form.purchaseUnit, purchaseToBase: Number(form.purchaseToBase), reorderPoint: Number(form.reorderPoint) || 0, reorderQuantity: Number(form.reorderQuantity) || 0 });
      setForm({ sku: '', nameTh: '', nameEn: '', baseUnit: 'gram', purchaseUnit: 'bag', purchaseToBase: '1', reorderPoint: '0', reorderQuantity: '0' });
      setMessage('บันทึกวัตถุดิบแล้ว'); await onCreated();
    } catch { setMessage('ยังบันทึกไม่ได้: ต้องเข้าสู่ระบบและตั้งค่า Supabase'); }
    finally { setBusy(false); }
  }
  return <><SectionTitle title="วัตถุดิบ" subtitle="เพิ่มวัตถุดิบ หน่วยซื้อ หน่วยใช้ และจุดสั่งซื้อขั้นต่ำ" /><div className="operations-two-column"><form className="operations-card operations-form" onSubmit={submit}><h2>เพิ่มวัตถุดิบ</h2><label>SKU<input value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} placeholder="ING-COFFEE-001" /></label><label>ชื่อไทย<input value={form.nameTh} onChange={(event) => setForm({ ...form, nameTh: event.target.value })} placeholder="เมล็ดกาแฟ" /></label><label>ชื่ออังกฤษ<input value={form.nameEn} onChange={(event) => setForm({ ...form, nameEn: event.target.value })} placeholder="Coffee Beans" /></label><div className="operations-form-grid"><label>หน่วยใช้<input value={form.baseUnit} onChange={(event) => setForm({ ...form, baseUnit: event.target.value })} placeholder="gram" /></label><label>หน่วยซื้อ<input value={form.purchaseUnit} onChange={(event) => setForm({ ...form, purchaseUnit: event.target.value })} placeholder="bag" /></label></div><label>อัตราแปลงหน่วย<input type="number" min="0.001" step="0.001" value={form.purchaseToBase} onChange={(event) => setForm({ ...form, purchaseToBase: event.target.value })} /></label><div className="operations-form-grid"><label>จุดสั่งซื้อ<input type="number" min="0" step="0.001" value={form.reorderPoint} onChange={(event) => setForm({ ...form, reorderPoint: event.target.value })} /></label><label>จำนวนสั่งซื้อ<input type="number" min="0" step="0.001" value={form.reorderQuantity} onChange={(event) => setForm({ ...form, reorderQuantity: event.target.value })} /></label></div><button className="dark-button" disabled={busy}>{busy ? 'กำลังบันทึก' : 'บันทึกวัตถุดิบ'}</button>{message && <div className="form-message">{message}</div>}</form><div className="operations-card"><h2>รายการวัตถุดิบ</h2><table className="operations-table compact"><thead><tr><th>SKU</th><th>รายการ</th><th>หน่วย</th><th>คงเหลือ</th></tr></thead><tbody>{inventory.map((item) => <tr key={item.inventory_item_id}><td>{item.sku}</td><td>{item.name_th}<small>{item.name_en}</small></td><td>{item.base_unit}</td><td>{item.quantity_on_hand.toLocaleString('th-TH')}</td></tr>)}</tbody></table></div></div></>;
}
function ProductsPanel({ context, categories, products, inventory, onCreated }: { context: TenantContext; categories: CategorySummary[]; products: ProductSummary[]; inventory: InventoryStatus[]; onCreated: () => Promise<void> }) {
  type RecipeLine = { inventoryItemId: string; quantity: string };
  const [productForm, setProductForm] = useState({ sku: '', nameTh: '', nameEn: '', price: '' });
  const [productId, setProductId] = useState(products[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const [recipeLines, setRecipeLines] = useState<RecipeLine[]>([{ inventoryItemId: inventory[0]?.inventory_item_id ?? '', quantity: '1' }]);
  const [yieldQuantity, setYieldQuantity] = useState('1');
  const [wastePercent, setWastePercent] = useState('0');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (categories.length && !categories.some((category) => category.id === categoryId)) setCategoryId(categories[0].id); }, [categories, categoryId]);
  async function submitProduct(event: FormEvent) {
    event.preventDefault(); if (!productForm.sku || !productForm.nameTh || Number(productForm.price) < 0) return;
    setBusy(true); setMessage('');
    try { const id = await createProduct({ organizationId: context.organizationId, branchId: context.branchId, categoryId: categoryId || null, sku: productForm.sku, nameTh: productForm.nameTh, nameEn: productForm.nameEn, price: Number(productForm.price) }); setProductId(id); setProductForm({ sku: '', nameTh: '', nameEn: '', price: '' }); setMessage('สร้างสินค้าและราคาเริ่มต้นแล้ว'); await onCreated(); }
    catch { setMessage('สร้างสินค้าไม่ได้: ต้องเข้าสู่ระบบและมีสิทธิ์ Manager'); }
    finally { setBusy(false); }
  }
  async function submitRecipe(event: FormEvent) {
    event.preventDefault(); if (!productId || recipeLines.some((line) => !line.inventoryItemId || Number(line.quantity) <= 0)) return;
    setBusy(true); setMessage('');
    try { await saveRecipeVersion({ productId, branchId: context.branchId, yieldQuantity: Number(yieldQuantity), wastePercent: Number(wastePercent), lines: recipeLines.map((line) => ({ inventoryItemId: line.inventoryItemId, quantity: Number(line.quantity) })) }); setMessage('บันทึกสูตรและคำนวณต้นทุนแล้ว'); await onCreated(); }
    catch { setMessage('บันทึกสูตรไม่ได้: ตรวจสอบสินค้า วัตถุดิบ และสิทธิ์ Manager'); }
    finally { setBusy(false); }
  }
  function addRecipeLine() { const item = inventory.find((entry) => !recipeLines.some((line) => line.inventoryItemId === entry.inventory_item_id)) ?? inventory[0]; if (item) setRecipeLines((current) => [...current, { inventoryItemId: item.inventory_item_id, quantity: '1' }]); }
  return <><SectionTitle title="สินค้าและสูตร" subtitle="สร้างสินค้า ราคาเริ่มต้น และบันทึก Recipe Version เพื่อคำนวณต้นทุน" /><div className="operations-two-column"><form className="operations-card operations-form" onSubmit={submitProduct}><h2>เพิ่มสินค้า</h2><label>SKU<input value={productForm.sku} onChange={(event) => setProductForm({ ...productForm, sku: event.target.value })} placeholder="COF-010" /></label><label>ชื่อไทย<input value={productForm.nameTh} onChange={(event) => setProductForm({ ...productForm, nameTh: event.target.value })} /></label><label>ชื่ออังกฤษ<input value={productForm.nameEn} onChange={(event) => setProductForm({ ...productForm, nameEn: event.target.value })} /></label><label>หมวดหมู่<select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">ไม่ระบุหมวดหมู่</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name_th} · {category.name_en}</option>)}</select></label><label>ราคาขาย<input type="number" min="0" step="0.01" value={productForm.price} onChange={(event) => setProductForm({ ...productForm, price: event.target.value })} /></label><button className="dark-button" disabled={busy}>บันทึกสินค้า</button></form><form className="operations-card operations-form" onSubmit={submitRecipe}><div className="operations-card-head"><h2>Recipe / BOM</h2><button type="button" className="secondary-button" onClick={addRecipeLine}>เพิ่มวัตถุดิบ</button></div><label>สินค้า<select value={productId} onChange={(event) => setProductId(event.target.value)}>{products.map((product) => <option key={product.id} value={product.id}>{product.sku} · {product.name_th}</option>)}</select></label>{recipeLines.map((line, index) => <div className="purchase-line" key={`${index}-${line.inventoryItemId}`}><label>วัตถุดิบ<select value={line.inventoryItemId} onChange={(event) => setRecipeLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, inventoryItemId: event.target.value } : entry))}>{inventory.map((item) => <option key={item.inventory_item_id} value={item.inventory_item_id}>{item.sku} · {item.name_th}</option>)}</select></label><label>ปริมาณต่อสูตร<input type="number" min="0.001" step="0.001" value={line.quantity} onChange={(event) => setRecipeLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, quantity: event.target.value } : entry))} /></label></div>)}<div className="operations-form-grid"><label>Yield<input type="number" min="0.001" step="0.001" value={yieldQuantity} onChange={(event) => setYieldQuantity(event.target.value)} /></label><label>ของเสีย %<input type="number" min="0" step="0.01" value={wastePercent} onChange={(event) => setWastePercent(event.target.value)} /></label></div><button className="dark-button" disabled={busy}>บันทึกสูตรและต้นทุน</button>{message && <div className="form-message">{message}</div>}</form></div><div className="operations-card"><h2>Product Catalog</h2><table className="operations-table"><thead><tr><th>SKU</th><th>สินค้า</th><th>สถานะ</th></tr></thead><tbody>{products.map((product) => <tr key={product.id}><td>{product.sku}</td><td>{product.name_th}<small>{product.name_en}</small></td><td><span className="status-tag">{product.active ? 'เปิดขาย' : 'ปิดขาย'}</span></td></tr>)}</tbody></table></div></>;
}

function SupplierPanel({ context, suppliers, onCreated }: { context: TenantContext; suppliers: SupplierSummary[]; onCreated: () => Promise<void> }) { const [code, setCode] = useState(''); const [name, setName] = useState(''); const [contact, setContact] = useState(''); const [phone, setPhone] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false); async function submit(event: FormEvent) { event.preventDefault(); if (!code || !name) return; setBusy(true); setMessage(''); try { await createSupplier({ organizationId: context.organizationId, code, name, contactName: contact, phone }); setCode(''); setName(''); setContact(''); setPhone(''); setMessage('บันทึก Supplier แล้ว'); await onCreated(); } catch { setMessage('บันทึก Supplier ไม่ได้: ต้องเข้าสู่ระบบและมีสิทธิ์ Manager'); } finally { setBusy(false); } } return <><SectionTitle title="Supplier" subtitle="จัดการคู่ค้า ผู้ติดต่อ และข้อมูลสำหรับงานจัดซื้อ" /><div className="operations-two-column"><form className="operations-card operations-form" onSubmit={submit}><h2>เพิ่ม Supplier</h2><label>รหัส Supplier<input value={code} onChange={(event) => setCode(event.target.value)} placeholder="SUP-002" /></label><label>ชื่อ Supplier<input value={name} onChange={(event) => setName(event.target.value)} placeholder="ผู้จัดจำหน่าย" /></label><label>ผู้ติดต่อ<input value={contact} onChange={(event) => setContact(event.target.value)} /></label><label>โทรศัพท์<input value={phone} onChange={(event) => setPhone(event.target.value)} /></label><button className="dark-button" disabled={busy}>บันทึก Supplier</button>{message && <div className="form-message">{message}</div>}</form><div className="operations-card"><h2>รายชื่อ Supplier</h2><table className="operations-table"><thead><tr><th>รหัส</th><th>ชื่อ</th><th>ผู้ติดต่อ</th><th>โทรศัพท์</th></tr></thead><tbody>{suppliers.map((supplier) => <tr key={supplier.id}><td>{supplier.code}</td><td>{supplier.name}</td><td>{supplier.contact_name}</td><td>{supplier.phone || '-'}</td></tr>)}</tbody></table></div></div></>; }
function PurchasePanel({ context, purchases, inventory, suppliers, onCreated }: { context: TenantContext; purchases: PurchaseOrderSummary[]; inventory: InventoryStatus[]; suppliers: SupplierSummary[]; onCreated: () => Promise<void> }) {
  type DraftLine = { inventoryItemId: string; quantityOrdered: string; quantityReceived: string; unitCost: string };
  const first = inventory[0];
  const [lines, setLines] = useState<DraftLine[]>([{ inventoryItemId: first?.inventory_item_id ?? '', quantityOrdered: '1', quantityReceived: '1', unitCost: String(first?.average_cost ?? 0) }]);
  const [lastOrderId, setLastOrderId] = useState('');
  const [approved, setApproved] = useState(false);
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [selectedOrderStatus, setSelectedOrderStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { if (suppliers.length && !suppliers.some((supplier) => supplier.id === supplierId)) setSupplierId(suppliers[0].id); }, [suppliers, supplierId]);
  function updateLine(index: number, patch: Partial<DraftLine>) { setLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line)); }
  function selectItem(index: number, value: string) { const item = inventory.find((entry) => entry.inventory_item_id === value); updateLine(index, { inventoryItemId: value, unitCost: String(item?.average_cost ?? 0) }); }
  function addLine() { const item = inventory.find((entry) => !lines.some((line) => line.inventoryItemId === entry.inventory_item_id)) ?? first; if (item) setLines((current) => [...current, { inventoryItemId: item.inventory_item_id, quantityOrdered: '1', quantityReceived: '1', unitCost: String(item.average_cost) }]); }
  function removeLine(index: number) { if (lines.length > 1) setLines((current) => current.filter((_, lineIndex) => lineIndex !== index)); }
  async function openExistingOrder(orderId: string) {
    if (!orderId) { setLastOrderId(''); setSelectedOrderStatus(''); return; }
    const summary = purchases.find((purchase) => purchase.id === orderId);
    setBusy(true); setMessage('');
    try {
      const items = await loadPurchaseOrderItems(orderId);
      setLines(items.map((item) => ({ inventoryItemId: item.inventory_item_id, quantityOrdered: String(item.quantity_ordered), quantityReceived: String(Math.max(0, item.quantity_ordered - item.quantity_received)), unitCost: String(item.unit_cost) })));
      setLastOrderId(orderId); setSelectedOrderStatus(summary?.status ?? ''); setApproved(summary?.status === 'approved' || summary?.status === 'partially_received'); setMessage('เปิดใบสั่งซื้อเดิมแล้ว');
    } catch { setMessage('โหลดรายละเอียดใบสั่งซื้อไม่สำเร็จ'); }
    finally { setBusy(false); }
  }
  async function createOrder(event: FormEvent) {
    event.preventDefault();
    if (!supplierId || !lines.length || lines.some((line) => !line.inventoryItemId || Number(line.quantityOrdered) <= 0 || Number(line.unitCost) < 0)) { setMessage('กรุณาเลือก Supplier และวัตถุดิบให้ครบ'); return; }
    setBusy(true); setMessage('');
    try {
      const orderId = await createPurchaseOrder({ branchId: context.branchId, supplierId, orderNumber: `PO-${Date.now()}`, items: lines.map((line) => ({ inventoryItemId: line.inventoryItemId, quantityOrdered: Number(line.quantityOrdered), unitCost: Number(line.unitCost) })) });
      setLastOrderId(orderId); setSelectedOrderStatus('submitted'); setApproved(false); setMessage('สร้างใบสั่งซื้อแล้ว กรุณาอนุมัติก่อนรับสินค้า'); await onCreated();
    } catch { setMessage('ยังสร้างใบสั่งซื้อไม่ได้: ต้องเข้าสู่ระบบและตั้งค่า Supabase'); }
    finally { setBusy(false); }
  }
  async function approveOrder() {
    if (!lastOrderId) return;
    setBusy(true); setMessage('');
    try { await approvePurchaseOrder(lastOrderId); setApproved(true); setSelectedOrderStatus('approved'); setMessage('อนุมัติใบสั่งซื้อแล้ว สามารถรับสินค้าเต็มจำนวนหรือบางส่วนได้'); await onCreated(); }
    catch { setMessage('อนุมัติไม่สำเร็จ กรุณาตรวจสอบสิทธิ์ Manager'); }
    finally { setBusy(false); }
  }
  async function receiveOrder() {
    if (!lastOrderId || !approved || lines.some((line) => Number(line.quantityReceived) <= 0 || Number(line.quantityReceived) > Number(line.quantityOrdered))) return;
    setBusy(true); setMessage('');
    try {
      const receiptId = await createPurchaseReceipt({ purchaseOrderId: lastOrderId, receiptNumber: `GR-${Date.now()}`, items: lines.map((line) => ({ inventoryItemId: line.inventoryItemId, quantityReceived: Number(line.quantityReceived), unitCost: Number(line.unitCost) })) });
      await receivePurchaseReceipt(receiptId); setLastOrderId(''); setApproved(false); setSelectedOrderStatus(''); setMessage('รับสินค้าเข้าสต็อกแล้ว สามารถเปิดใบเดิมเพื่อรับงวดถัดไปได้'); await onCreated();
    } catch { setMessage('รับสินค้าไม่สำเร็จ: จำนวนรับต้องไม่เกินจำนวนสั่งซื้อคงเหลือ'); }
    finally { setBusy(false); }
  }
  const draftTotal = lines.reduce((sum, line) => sum + Number(line.quantityOrdered || 0) * Number(line.unitCost || 0), 0);
  return <><SectionTitle title="การจัดซื้อ" subtitle="สร้างใบสั่งซื้อหลายรายการ อนุมัติ และรับสินค้าเต็มจำนวนหรือบางส่วน" /><div className="operations-two-column"><form className="operations-card operations-form" onSubmit={createOrder}><div className="operations-card-head"><h2>สร้าง / เปิดใบสั่งซื้อ</h2><button type="button" className="secondary-button" onClick={addLine}>เพิ่มวัตถุดิบ</button></div><label>Supplier<select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} disabled={busy}><option value="">เลือก Supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.code} · {supplier.name}</option>)}</select></label><label>เปิดใบสั่งซื้อเดิม<select value={lastOrderId} onChange={(event) => void openExistingOrder(event.target.value)} disabled={busy}><option value="">สร้างใบใหม่</option>{purchases.map((item) => <option key={item.id} value={item.id}>{item.order_number} · {item.status}</option>)}</select></label>{lines.map((line, index) => <div className="purchase-line" key={`${index}-${line.inventoryItemId}`}><label>วัตถุดิบ<select value={line.inventoryItemId} onChange={(event) => selectItem(index, event.target.value)}>{inventory.map((item) => <option key={item.inventory_item_id} value={item.inventory_item_id}>{item.sku} · {item.name_th}</option>)}</select></label><div className="operations-form-grid"><label>จำนวนสั่ง<input type="number" min="0.001" step="0.001" value={line.quantityOrdered} onChange={(event) => updateLine(index, { quantityOrdered: event.target.value })} /></label><label>จำนวนรับงวดนี้<input type="number" min="0" step="0.001" value={line.quantityReceived} onChange={(event) => updateLine(index, { quantityReceived: event.target.value })} /></label></div><label>ราคาซื้อต่อหน่วย<input type="number" min="0" step="0.0001" value={line.unitCost} onChange={(event) => updateLine(index, { unitCost: event.target.value })} /></label>{lines.length > 1 && <button type="button" className="line-remove" onClick={() => removeLine(index)}>ลบรายการนี้</button>}</div>)}<div className="operations-form-note">ยอดสั่งซื้อประมาณ {money.format(draftTotal)} · สถานะ {selectedOrderStatus || 'ใบใหม่'} · รับงวดนี้ได้ไม่เกินจำนวนคงเหลือ</div>{!lastOrderId && <button className="dark-button" disabled={busy || !supplierId}>{busy ? 'กำลังบันทึก' : 'สร้างใบสั่งซื้อ'}</button>}{lastOrderId && !approved && selectedOrderStatus !== 'received' && <button type="button" className="secondary-button" onClick={() => void approveOrder()} disabled={busy}>อนุมัติใบสั่งซื้อนี้</button>}{lastOrderId && approved && selectedOrderStatus !== 'received' && <button type="button" className="secondary-button" onClick={() => void receiveOrder()} disabled={busy}>รับสินค้าเข้าสต็อกตามจำนวนงวดนี้</button>}{message && <div className="form-message">{message}</div>}</form><div className="operations-card"><div className="operations-card-head"><h2>Purchase Orders</h2><span className="status-tag">{suppliers.find((supplier) => supplier.id === supplierId)?.name ?? 'ยังไม่เลือก Supplier'}</span></div><table className="operations-table"><thead><tr><th>เลขที่</th><th>Supplier</th><th>วันที่</th><th>ยอดรวม</th><th>สถานะ</th></tr></thead><tbody>{purchases.map((item) => <tr key={item.id}><td>{item.order_number}</td><td>{item.supplier_name}</td><td>{new Date(item.ordered_at).toLocaleDateString('th-TH')}</td><td>{money.format(item.grand_total)}</td><td><span className="status-tag">{item.status}</span></td></tr>)}</tbody></table></div></div></>;
}
function ExpensePanel({ context, categories, expenses, onCreated }: { context: TenantContext; categories: ExpenseCategorySummary[]; expenses: ExpenseSummary[]; onCreated: () => Promise<void> }) { const [description, setDescription] = useState(''); const [amount, setAmount] = useState(''); const [categoryId, setCategoryId] = useState(categories[0]?.id ?? ''); const [busy, setBusy] = useState(false); useEffect(() => { if (categories.length && !categories.some((category) => category.id === categoryId)) setCategoryId(categories[0].id); }, [categories, categoryId]); async function submit(event: FormEvent) { event.preventDefault(); if (!description || Number(amount) <= 0 || !categoryId) return; setBusy(true); try { await createExpense({ organizationId: context.organizationId, branchId: context.branchId, categoryId, expenseNumber: `EXP-${Date.now()}`, expenseDate: new Date().toISOString().slice(0, 10), description, amount: Number(amount), paymentMethod: 'cash' }); setDescription(''); setAmount(''); await onCreated(); } catch { /* local preview keeps the form usable without a backend */ } finally { setBusy(false); } } return <><SectionTitle title="รายรับรายจ่าย" subtitle="บันทึกรายจ่าย ตรวจสอบสถานะ และเตรียมกระทบยอดกับเงินสด" /><div className="operations-two-column"><form className="operations-card operations-form" onSubmit={submit}><h2>บันทึกรายจ่าย</h2><label>หมวดหมู่<select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>{categories.map((category) => <option key={category.id} value={category.id}>{category.name_th}</option>)}</select></label><label>รายละเอียด<input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="เช่น ค่าน้ำแข็ง" /></label><label>จำนวนเงิน<input type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></label><button className="dark-button" disabled={busy || !categoryId}>{busy ? 'กำลังบันทึก' : 'บันทึกรายการ'}</button></form><div className="operations-card"><h2>รายการล่าสุด</h2><table className="operations-table compact"><thead><tr><th>รายการ</th><th>วันที่</th><th>จำนวนเงิน</th></tr></thead><tbody>{expenses.map((item) => <tr key={item.id}><td>{item.description}<small>{item.expense_number}</small></td><td>{item.expense_date}</td><td>{money.format(item.amount)}</td></tr>)}</tbody></table></div></div></>; }
function ReportsPanel({ summary }: { summary: OperationsSummary }) {
  const [message, setMessage] = useState('');
  function exportCsv() {
    const rows = [['รายการ', 'จำนวนเงิน (THB)'], ['รายรับจากการขาย', summary.grossSales], ['ต้นทุนสินค้า', summary.costOfGoods], ['ค่าใช้จ่าย', summary.expenses], ['กำไรขั้นต้นประมาณการ', summary.grossProfit]];
    const csv = `\ufeff${rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `synkolab-pnl-${new Date().toISOString().slice(0, 10)}.csv`; anchor.click(); URL.revokeObjectURL(url); setMessage('ดาวน์โหลดรายงาน CSV แล้ว');
  }
  return <><SectionTitle title="รายงาน" subtitle="รายงานยอดขาย ต้นทุน ค่าใช้จ่าย และกำไรของสาขา" /><div className="operations-card"><h2>Profit & Loss Summary</h2><div className="report-lines"><div><span>รายรับจากการขาย</span><strong>{money.format(summary.grossSales)}</strong></div><div><span>ต้นทุนสินค้า</span><strong>{money.format(summary.costOfGoods)}</strong></div><div><span>ค่าใช้จ่าย</span><strong>{money.format(summary.expenses)}</strong></div><div className="report-total"><span>กำไรสุทธิประมาณการ</span><strong>{money.format(summary.grossProfit)}</strong></div></div><button className="dark-button" onClick={exportCsv}>Export CSV</button>{message && <div className="form-message">{message}</div>}</div></>;
}
