import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createOrder, syncPendingOrders } from './features/orders/orderRepository';
import type { CartItem, CreateOrderPayload, ModifierGroup, Product, ServiceType } from './types/pos';
import { isBackendConfigured } from './lib/supabase';
import { currentSession, onAuthChange, signIn, signOut } from './lib/auth';
import { loadCatalog } from './lib/catalogRepository';
import type { Session } from '@supabase/supabase-js';
import { StoreOperations } from './features/storeOperations/StoreOperations';
import { useSharedOrder } from './features/orders/sharedOrder';
import { clearActiveOrder, loadActiveOrder, saveActiveOrder, subscribeToActiveOrder } from './features/orders/remoteOrder';
import { bootstrapOrganization, loadTenantContext, LOCAL_TENANT_CONTEXT } from './lib/tenantContext';
import type { TenantContext } from './types/tenant';

const demoProducts: Product[] = [
  { id: '00000000-0000-0000-0000-000000002001', sku: 'COF-001', name_th: 'อเมริกาโน่', name_en: 'Americano', price: 65, category: 'กาแฟ' },
  { id: '00000000-0000-0000-0000-000000002002', sku: 'COF-002', name_th: 'ลาเต้', name_en: 'Latte', price: 85, category: 'กาแฟ' },
  { id: '00000000-0000-0000-0000-000000002003', sku: 'BEV-001', name_th: 'ชาไทย', name_en: 'Thai Tea', price: 70, category: 'เครื่องดื่ม' },
  { id: '00000000-0000-0000-0000-000000002004', sku: 'SNK-001', name_th: 'ครัวซองต์เนยสด', name_en: 'Butter Croissant', price: 75, category: 'อาหารว่าง' },
];

const money = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 2 });

function modifierOptions(product: Product, modifierIds: string[]) {
  return (product.modifierGroups ?? []).flatMap((group) => group.options.filter((option) => modifierIds.includes(option.id)));
}

function itemUnitPrice(item: CartItem) {
  return item.product.price + modifierOptions(item.product, item.modifierIds).reduce((sum, option) => sum + option.price_delta, 0);
}

function itemLineTotal(item: CartItem) {
  return itemUnitPrice(item) * item.quantity;
}

function selectedModifierNames(item: CartItem) {
  return modifierOptions(item.product, item.modifierIds).map((option) => option.name_th).join(' · ');
}

function normalizedModifiersLabel(product: Product, modifierIds: string[]) {
  return modifierOptions(product, modifierIds).map((option) => option.name_th).join(' · ');
}

export function App() {
  const params = new URLSearchParams(window.location.search);
  const customerDisplay = params.get('display') === 'customer' || params.get('view') === 'customer';
  const storeOperations = params.get('view') === 'operations' || params.get('view') === 'store-operations';
  const [session, setSession] = useState<Session | null | undefined>(isBackendConfigured ? undefined : null);
  const [tenant, setTenant] = useState<TenantContext | null>(isBackendConfigured ? null : LOCAL_TENANT_CONTEXT);
  const [tenantLoading, setTenantLoading] = useState(isBackendConfigured);
  const [tenantError, setTenantError] = useState('');
  const [products, setProducts] = useState<Product[]>(isBackendConfigured ? [] : demoProducts);
  const { order, updateCart, setServiceType, clearOrder, replaceOrder } = useSharedOrder();
  const { cart, serviceType } = order;
  const [modifierProduct, setModifierProduct] = useState<Product | null>(null);
  const [category, setCategory] = useState('ทั้งหมด');
  const [notice, setNotice] = useState('พร้อมรับออร์เดอร์');
  const [online, setOnline] = useState(navigator.onLine);
  const [remoteOrderReady, setRemoteOrderReady] = useState(!isBackendConfigured);
  const remoteSnapshotRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isBackendConfigured) return;
    let mounted = true;
    void currentSession().then((value) => { if (mounted) setSession(value); }).catch(() => { if (mounted) setSession(null); });
    const unsubscribe = onAuthChange((_event, value) => { if (mounted) setSession(value); });
    return () => { mounted = false; unsubscribe?.(); };
  }, []);

  useEffect(() => {
    if (!isBackendConfigured || !session) { setTenantLoading(Boolean(isBackendConfigured && session === undefined)); return; }
    let mounted = true;
    setTenantLoading(true); setTenantError('');
    void loadTenantContext().then((value) => { if (mounted) setTenant(value); }).catch(() => { if (mounted) { setTenant(null); setTenantError('ยังไม่ได้ตั้งค่าองค์กรหรือสาขาสำหรับบัญชีนี้'); } }).finally(() => { if (mounted) setTenantLoading(false); });
    return () => { mounted = false; };
  }, [session]);

  useEffect(() => {
    if ((!isBackendConfigured && !import.meta.env.DEV) || (isBackendConfigured && (!session || !tenant))) return;
    void loadCatalog(tenant?.branchId ?? LOCAL_TENANT_CONTEXT.branchId).then((items) => {
      if (items.length) setProducts(items);
      else if (isBackendConfigured) setNotice('ยังไม่มีสินค้าในสาขานี้ กรุณาเพิ่มเมนูใน Store Operations');
    }).catch(() => setNotice(isBackendConfigured ? 'โหลดเมนูจาก Supabase ไม่สำเร็จ กรุณาตรวจสอบสิทธิ์และการเชื่อมต่อ' : 'ยังไม่พบ Local DB ใช้เมนูสำรองชั่วคราว'));
  }, [session, tenant]);

  useEffect(() => {
    if (!isBackendConfigured || !session || !tenant) { setRemoteOrderReady(true); return; }
    let mounted = true;
    setRemoteOrderReady(false);
    void loadActiveOrder(tenant.branchId, tenant.terminalId).then((remote) => {
      if (!mounted) return;
      if (remote) { remoteSnapshotRef.current = JSON.stringify(remote); replaceOrder(remote); }
      setRemoteOrderReady(true);
    }).catch(() => { if (mounted) setRemoteOrderReady(true); });
    const unsubscribe = subscribeToActiveOrder(tenant.branchId, tenant.terminalId, (remote) => {
      if (!mounted) return;
      const next = remote ?? { cart: [], serviceType: 'dine_in' as const };
      remoteSnapshotRef.current = JSON.stringify(next);
      replaceOrder(next);
    });
    return () => { mounted = false; unsubscribe?.(); };
  }, [session, tenant, replaceOrder]);

  useEffect(() => {
    if (!isBackendConfigured || !session || !tenant || !remoteOrderReady) return;
    const serialized = JSON.stringify(order);
    if (remoteSnapshotRef.current === serialized) { remoteSnapshotRef.current = null; return; }
    const timer = window.setTimeout(() => { void saveActiveOrder(tenant.branchId, tenant.terminalId, order).catch(() => undefined); }, 180);
    return () => window.clearTimeout(timer);
  }, [order, remoteOrderReady, session, tenant]);

  useEffect(() => {
    const setConnection = () => setOnline(navigator.onLine);
    window.addEventListener('online', setConnection);
    window.addEventListener('offline', setConnection);
    return () => {
      window.removeEventListener('online', setConnection);
      window.removeEventListener('offline', setConnection);
    };
  }, []);

  useEffect(() => {
    if (!online || (isBackendConfigured && !session)) return;
    void syncPendingOrders().then((count) => {
      if (count) setNotice(`ซิงค์ออร์เดอร์ ${count} รายการแล้ว`);
    }).catch(() => setNotice('ซิงค์ออร์เดอร์ไม่สำเร็จ จะลองใหม่เมื่อเชื่อมต่อได้'));
  }, [online, session]);

  const categories = ['ทั้งหมด', ...new Set(products.map((product) => product.category))];
  const visibleProducts = category === 'ทั้งหมด' ? products : products.filter((product) => product.category === category);
  const total = useMemo(() => cart.reduce((sum, item) => sum + itemLineTotal(item), 0), [cart]);

  function addProduct(product: Product, modifierIds: string[] = []) {
    updateCart((current) => {
      const normalizedModifiers = [...modifierIds].sort();
      const existing = current.find((item) => item.product.id === product.id && [...item.modifierIds].sort().join('|') === normalizedModifiers.join('|'));
      if (existing) return current.map((item) => item.clientItemId === existing.clientItemId ? { ...item, quantity: item.quantity + 1 } : item);
      return [...current, { clientItemId: crypto.randomUUID(), product, quantity: 1, modifierIds: normalizedModifiers, notes: '' }];
    });
    setNotice(`${product.name_th}${normalizedModifiersLabel(product, modifierIds) ? ` · ${normalizedModifiersLabel(product, modifierIds)}` : ''} เพิ่มในออร์เดอร์แล้ว`);
  }

  function beginAddProduct(product: Product) {
    if (product.modifierGroups?.length) setModifierProduct(product);
    else addProduct(product);
  }

  function changeQuantity(itemId: string, delta: number) {
    updateCart((current) => current.flatMap((item) => item.clientItemId === itemId
      ? (item.quantity + delta > 0 ? [{ ...item, quantity: item.quantity + delta }] : [])
      : [item]));
  }

  async function checkout(method: 'cash' | 'qr') {
    if (!cart.length) return;
    const payload: CreateOrderPayload = {
      client_order_id: crypto.randomUUID(),
      branch_id: tenant?.branchId ?? LOCAL_TENANT_CONTEXT.branchId,
      terminal_id: tenant?.terminalId ?? LOCAL_TENANT_CONTEXT.terminalId,
      service_type: serviceType,
      items: cart.map((item) => ({ product_id: item.product.id, quantity: item.quantity, modifier_ids: item.modifierIds, notes: item.notes })),
      payments: [{ client_payment_id: crypto.randomUUID(), method, amount: total, status: method === 'cash' ? 'confirmed' : 'pending' }],
    };
    const result = await createOrder(payload);
    clearOrder();
    if (isBackendConfigured && session && tenant) void clearActiveOrder(tenant.branchId, tenant.terminalId).catch(() => undefined);
    setNotice(result.status === 'synced' ? 'บันทึกออร์เดอร์แล้ว' : 'บันทึกไว้ในเครื่อง รอซิงค์เมื่อออนไลน์');
  }

  async function sync() {
    const count = await syncPendingOrders();
    setNotice(count ? `ซิงค์ออร์เดอร์ ${count} รายการแล้ว` : 'ยังไม่มีออร์เดอร์ที่รอซิงค์');
  }

  if (isBackendConfigured && session === undefined) return <div className="loading-screen">กำลังตรวจสอบการเข้าสู่ระบบ</div>;
  if (isBackendConfigured && !session) return <LoginScreen />;
  if (isBackendConfigured && tenantLoading) return <div className="loading-screen">กำลังโหลดข้อมูลองค์กรและสาขา</div>;
  if (isBackendConfigured && !tenant) return <OnboardingScreen error={tenantError} onComplete={() => { setTenantError(''); setTenantLoading(true); void loadTenantContext().then(setTenant).catch(() => setTenantError('ตั้งค่าองค์กรไม่สำเร็จ กรุณาลองใหม่')).finally(() => setTenantLoading(false)); }} />;

  if (storeOperations && tenant && !['owner', 'admin', 'manager', 'accountant'].includes(tenant.role)) return <AccessDeniedScreen role={tenant.role} />;
  if (storeOperations) return <StoreOperations context={tenant ?? LOCAL_TENANT_CONTEXT} />;
  if (customerDisplay) return <><CustomerDisplay products={products} categories={categories} category={category} setCategory={setCategory} cart={cart} total={total} serviceType={serviceType} setServiceType={setServiceType} addProduct={beginAddProduct} changeQuantity={changeQuantity} />{modifierProduct && <ModifierPicker product={modifierProduct} onCancel={() => setModifierProduct(null)} onConfirm={(modifierIds) => { addProduct(modifierProduct, modifierIds); setModifierProduct(null); }} />}</>;

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand-mark">SYNKOLAB</div>
        <div className="brand-subtitle">SANIT Coffee & Bar</div>
        <nav>
          <button className="nav-item active">หน้าขาย</button>
          <button className="nav-item">หมวดหมู่</button>
          <button className="nav-item">โปรโมชั่น</button>
        </nav>
        <div className="sidebar-footer"><span className={online ? 'status-dot online' : 'status-dot'} />{online ? 'ออนไลน์' : 'ออฟไลน์'}</div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div><span className="eyebrow">STAFF POS / TERMINAL T01</span><h1>รายการขาย</h1></div>
          <div className="top-actions"><button className="quiet-button" onClick={sync}>ซิงค์ข้อมูล</button>{session && <button className="quiet-button" onClick={() => void signOut()}>ออกจากระบบ</button>}<span className="backend-badge">{isBackendConfigured ? 'Supabase พร้อมใช้' : 'Local PostgreSQL / SQLite'}</span></div>
        </header>
        <div className="content-grid">
          <section className="catalog-panel">
            <div className="category-tabs">{categories.map((item) => <button key={item} className={category === item ? 'category-tab selected' : 'category-tab'} onClick={() => setCategory(item)}>{item}</button>)}</div>
            <div className="product-grid">{visibleProducts.map((product) => <button className="product-card" key={product.id} onClick={() => beginAddProduct(product)}><div className="product-image">{product.image_path ? <img src={product.image_path} alt="" /> : <span>{product.sku}</span>}</div><div className="product-name">{product.name_th}</div><div className="product-name-en">{product.name_en}</div><div className="product-price">{money.format(product.price)}</div>{product.modifierGroups?.length ? <div className="product-modifier-hint">เลือกตัวเลือก</div> : null}</button>)}</div>
          </section>
          <aside className="order-panel">
            <div className="order-heading"><div><span className="eyebrow">CURRENT ORDER</span><h2>ออร์เดอร์ใหม่</h2></div><button className="clear-button" onClick={clearOrder}>ล้าง</button></div>
            <div className="service-toggle"><button className={serviceType === 'dine_in' ? 'selected' : ''} onClick={() => setServiceType('dine_in')}>รับประทานที่ร้าน</button><button className={serviceType === 'takeaway' ? 'selected' : ''} onClick={() => setServiceType('takeaway')}>กลับบ้าน</button></div>
            <div className="cart-list">{cart.length ? cart.map((item) => <div className="cart-row" key={item.clientItemId}><div className="cart-info"><strong>{item.product.name_th}</strong><span>{selectedModifierNames(item) || `${money.format(itemUnitPrice(item))} ต่อรายการ`}</span></div><div className="quantity-control"><button onClick={() => changeQuantity(item.clientItemId, -1)} aria-label="ลดจำนวน">−</button><span>{item.quantity}</span><button onClick={() => changeQuantity(item.clientItemId, 1)} aria-label="เพิ่มจำนวน">+</button></div><strong>{money.format(itemLineTotal(item))}</strong></div>) : <div className="empty-state">ยังไม่มีสินค้าในออร์เดอร์</div>}</div>
            <div className="order-summary"><div><span>ยอดรวม</span><strong>{money.format(total)}</strong></div><div><span>ส่วนลด</span><strong>{money.format(0)}</strong></div><div className="grand-total"><span>ยอดชำระ</span><strong>{money.format(total)}</strong></div></div>
            <div className="payment-actions"><button className="pay-button cash" disabled={!cart.length} onClick={() => checkout('cash')}>รับเงินสด</button><button className="pay-button qr" disabled={!cart.length} onClick={() => checkout('qr')}>QR Payment</button></div>
            <div className="notice">{notice}</div>
          </aside>
        </div>
      </section>
      {modifierProduct && <ModifierPicker product={modifierProduct} onCancel={() => setModifierProduct(null)} onConfirm={(modifierIds) => { addProduct(modifierProduct, modifierIds); setModifierProduct(null); }} />}
    </main>
  );
}

function OnboardingScreen({ error, onComplete }: { error: string; onComplete: () => void }) {
  const [form, setForm] = useState({ organizationName: '', organizationSlug: '', branchCode: 'MAIN', branchName: 'สาขาหลัก', terminalCode: 'T01', terminalName: 'Staff POS 01' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(error);
  useEffect(() => { setMessage(error); }, [error]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage('');
    try { await bootstrapOrganization(form); onComplete(); } catch { setMessage('สร้างข้อมูลองค์กรไม่สำเร็จ กรุณาตรวจสอบ slug หรือสิทธิ์บัญชี'); } finally { setBusy(false); }
  }
  return <main className="auth-screen"><form className="auth-card" onSubmit={submit}><div className="brand-mark">SYNKOLAB</div><div className="brand-subtitle">SANIT Coffee & Bar</div><span className="eyebrow">FIRST STORE SETUP</span><h1>ตั้งค่าร้านแรก</h1><label>ชื่อองค์กร<input required value={form.organizationName} onChange={(event) => setForm({ ...form, organizationName: event.target.value })} placeholder="ชื่อร้านของคุณ" /></label><label>รหัสองค์กร<input required pattern="[a-z0-9-]+" value={form.organizationSlug} onChange={(event) => setForm({ ...form, organizationSlug: event.target.value.toLowerCase() })} placeholder="my-coffee-shop" /></label><label>ชื่อสาขา<input required value={form.branchName} onChange={(event) => setForm({ ...form, branchName: event.target.value })} /></label>{message && <p className="auth-error">{message}</p>}<button className="pay-button cash" disabled={busy}>{busy ? 'กำลังสร้างข้อมูล' : 'เริ่มใช้งานร้าน'}</button><p className="auth-help">บัญชีนี้จะเป็น Owner และสามารถเพิ่มสาขา พนักงาน และ Terminal ได้ภายหลัง</p></form></main>;
}

function AccessDeniedScreen({ role }: { role: string }) {
  return <main className="loading-screen"><div><div className="brand-mark">SYNKOLAB</div><h1>ไม่มีสิทธิ์เข้าระบบจัดการร้าน</h1><p>บัญชีบทบาท {role} ใช้งานหน้าขายได้ แต่ต้องใช้ Manager หรือ Owner เพื่อเข้าระบบจัดการร้าน</p><button className="quiet-button" onClick={() => void signOut()}>ออกจากระบบ</button></div></main>;
}

function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    try { await signIn(email.trim(), password); }
    catch { setError('เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบอีเมลและรหัสผ่าน'); }
    finally { setBusy(false); }
  }

  return <main className="auth-screen"><form className="auth-card" onSubmit={submit}><div className="brand-mark">SYNKOLAB</div><div className="brand-subtitle">SANIT Coffee & Bar</div><span className="eyebrow">STAFF ACCESS</span><h1>เข้าสู่ระบบ POS</h1><label>อีเมล<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required /></label><label>รหัสผ่าน<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></label>{error && <p className="auth-error">{error}</p>}<button className="pay-button cash" disabled={busy}>{busy ? 'กำลังตรวจสอบ' : 'เข้าสู่ระบบ'}</button><p className="auth-help">บัญชีผู้ใช้และสิทธิ์สาขาจัดการผ่าน Supabase Auth</p></form></main>;
}

function defaultModifierSelections(groups: ModifierGroup[]) {
  return Object.fromEntries(groups.map((group) => [group.id, group.min_select > 0 ? group.options.slice(0, group.min_select).map((option) => option.id) : []]));
}

function ModifierPicker({ product, onCancel, onConfirm }: { product: Product; onCancel: () => void; onConfirm: (modifierIds: string[]) => void }) {
  const groups = product.modifierGroups ?? [];
  const [selected, setSelected] = useState<Record<string, string[]>>(() => defaultModifierSelections(groups));
  useEffect(() => { setSelected(defaultModifierSelections(groups)); }, [product.id]);
  const selectedIds = Object.values(selected).flat();
  const valid = groups.every((group) => {
    const count = selected[group.id]?.length ?? 0;
    return count >= group.min_select && count <= group.max_select;
  });
  const extraTotal = modifierOptions(product, selectedIds).reduce((sum, option) => sum + option.price_delta, 0);

  function toggle(group: ModifierGroup, optionId: string) {
    setSelected((current) => {
      const values = current[group.id] ?? [];
      if (group.max_select === 1) return { ...current, [group.id]: [optionId] };
      if (values.includes(optionId)) return { ...current, [group.id]: values.filter((id) => id !== optionId) };
      if (values.length >= group.max_select) return current;
      return { ...current, [group.id]: [...values, optionId] };
    });
  }

 return <div className="modifier-picker-backdrop" role="presentation"><section className="modifier-picker" role="dialog" aria-modal="true" aria-labelledby="modifier-picker-title"><header className="modifier-picker-header"><div><span className="eyebrow">CUSTOMIZE YOUR DRINK</span><h2 id="modifier-picker-title">{product.name_th}</h2><p>{product.name_en} · เริ่มต้น {money.format(product.price)}</p></div><button type="button" className="modifier-close" onClick={onCancel}>ปิด</button></header><div className="modifier-groups">{groups.map((group) => <fieldset key={group.id} className="modifier-group"><legend>{group.name_th}<small>{group.min_select > 0 ? `ต้องเลือกอย่างน้อย ${group.min_select}` : `เลือกได้ไม่เกิน ${group.max_select}`}</small></legend><div className="modifier-options">{group.options.map((option) => { const active = selected[group.id]?.includes(option.id); return <button type="button" key={option.id} className={active ? 'modifier-option selected' : 'modifier-option'} onClick={() => toggle(group, option.id)}><span><strong>{option.name_th}</strong><small>{option.name_en}</small></span><b>{option.price_delta ? `+${money.format(option.price_delta)}` : 'รวมแล้ว'}</b></button>; })}</div></fieldset>)}</div><footer className="modifier-picker-footer"><div><span>ราคาต่อแก้ว</span><strong>{money.format(product.price + extraTotal)}</strong></div><button type="button" className="customer-primary-button" disabled={!valid} onClick={() => onConfirm(selectedIds)}>เพิ่มลงรายการ</button></footer></section></div>;
}

function CustomerDisplay({ products, categories, category, setCategory, cart, total, serviceType, setServiceType, addProduct, changeQuantity }: {
  products: Product[];
  categories: string[];
  category: string;
  setCategory: (value: string) => void;
  cart: CartItem[];
  total: number;
  serviceType: ServiceType;
  setServiceType: (value: ServiceType) => void;
  addProduct: (product: Product) => void;
  changeQuantity: (itemId: string, delta: number) => void;
}) {
  const [showSummary, setShowSummary] = useState(false);
  const visibleProducts = category === 'ทั้งหมด' ? products : products.filter((product) => product.category === category);
  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const heroProduct = products[0];
  return <main className="customer-landing">
    <header className="customer-site-header"><a className="customer-brand" href="#top"><span className="brand-mark">SYNKOLAB</span><span>SANIT Coffee & Bar</span></a><nav className="customer-site-nav"><a href="#menu">เมนู</a><a href="#story">เรื่องราวของเรา</a><a href="#visit">แวะมาหาเรา</a></nav><button className="customer-header-order" onClick={() => setShowSummary(true)}>รายการของคุณ <span>{itemCount}</span></button></header>

    <section className="customer-hero" id="top">
      <div className="customer-hero-copy"><span className="customer-kicker">SANIT COFFEE & BAR · EVERYDAY RITUAL</span><h1>กาแฟดี ๆ<br /><em>ทำให้วันธรรมดา</em><br />น่าจดจำขึ้น</h1><p>คั่วสด ชงตามสั่ง และเลือกในแบบที่เป็นคุณ เริ่มต้นรายการได้จากเมนูด้านล่าง</p><div className="customer-hero-actions"><a className="customer-primary-button" href="#menu">ดูเมนูทั้งหมด</a>{heroProduct && <button className="customer-text-button" onClick={() => addProduct(heroProduct)}>สั่ง {heroProduct.name_th} <span>+</span></button>}</div></div>
      <div className="customer-hero-art" aria-label="เมล็ดกาแฟและแก้วกาแฟของ SANIT Coffee & Bar"><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-cup"><span>SANIT</span><small>COFFEE & BAR</small></div><span className="hero-bean bean-one" /><span className="hero-bean bean-two" /><span className="hero-bean bean-three" /><div className="hero-art-caption"><strong>BREWED<br />FOR YOU</strong><span>คัดสรรทุกแก้ว<br />ด้วยความตั้งใจ</span></div></div>
    </section>

    <section className="customer-intro"><span className="customer-kicker">A BETTER BREAK, ONE CUP AT A TIME</span><h2>เมนูที่ทำให้คุณอยากแวะมาอีก</h2><p>เลือกกาแฟ เครื่องดื่ม และของว่างที่เข้ากับจังหวะของคุณ แล้วให้เราชงแก้วถัดไปให้</p></section>

    <section className="customer-menu-section" id="menu"><div className="customer-section-heading"><div><span className="customer-kicker">THE MENU</span><h2>เลือกสิ่งที่ใช่สำหรับวันนี้</h2></div><span>กดที่เมนูเพื่อเพิ่มลงในรายการ</span></div><div className="customer-category-tabs" role="tablist" aria-label="หมวดหมู่เมนู">{categories.map((item) => <button key={item} role="tab" aria-selected={category === item} className={category === item ? 'selected' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div><div className="customer-product-grid">{visibleProducts.map((product) => <button className="customer-product-card" key={product.id} onClick={() => addProduct(product)}><div className="customer-product-image">{product.image_path ? <img src={product.image_path} alt="" /> : <span>{product.sku}</span>}</div><strong>{product.name_th}</strong><small>{product.name_en}</small><span>{money.format(product.price)}</span><em>{product.modifierGroups?.length ? 'เลือกตัวเลือก' : 'เพิ่มรายการ'}</em></button>)}</div></section>

    <section className="customer-feature-band"><div><span className="customer-kicker">THE SANIT SIGNATURE</span><h2>ชงสดทุกแก้ว<br /><em>ในจังหวะของคุณ</em></h2><p>เลือกความเข้ม เลือกความหวาน และเติมสิ่งที่คุณชอบได้จากรายการของคุณ</p><a href="#menu" className="customer-outline-button">เลือกเมนู</a></div><div className="feature-cup"><div className="feature-cup-liquid" /><span>วันนี้<br />ดื่มอะไรดี</span></div></section>

    <section className="customer-story-section" id="story"><div className="customer-story-visual"><span>EST. 2024</span><strong>GOOD<br />COFFEE<br />GOOD<br />COMPANY</strong></div><div className="customer-story-copy"><span className="customer-kicker">OUR STORY</span><h2>มากกว่ากาแฟ<br /><em>คือช่วงเวลาที่ได้พัก</em></h2><p>สนิทเกิดจากความตั้งใจที่จะทำให้ร้านกาแฟเป็นพื้นที่ที่คุณเข้ามาแล้วรู้สึกสบายใจ ไม่ว่าจะเป็นเช้าที่เร่งรีบ บ่ายที่อยากเปลี่ยนบรรยากาศ หรือเย็นที่อยากนั่งคุยกับคนที่คุณชอบ</p><div className="story-points"><span>คั่วสดและเลือกวัตถุดิบอย่างตั้งใจ</span><span>ชงตามออร์เดอร์ทุกแก้ว</span><span>พื้นที่ที่พร้อมต้อนรับคุณเสมอ</span></div></div></section>

    <section className="customer-visit-section" id="visit"><div><span className="customer-kicker">MAKE IT YOURS</span><h2>เลือกวิธีรับออร์เดอร์</h2><p>รายการจะอัปเดตไปที่จอพนักงานทันที เมื่อพร้อมแล้วพนักงานจะสรุปยอดและชำระเงินให้คุณ</p><div className="customer-service-choice"><button className={serviceType === 'dine_in' ? 'selected' : ''} onClick={() => setServiceType('dine_in')}>รับประทานที่ร้าน</button><button className={serviceType === 'takeaway' ? 'selected' : ''} onClick={() => setServiceType('takeaway')}>กลับบ้าน</button></div></div><div className="customer-visit-card"><span className="customer-kicker">SANIT MAIN</span><h3>แวะมาหาเรา</h3><p>เปิดทุกวัน · พร้อมเสิร์ฟกาแฟและช่วงเวลาดี ๆ</p><a href="#top">กลับขึ้นด้านบน ↑</a></div></section>

    <footer className="customer-site-footer"><div><span className="brand-mark">SYNKOLAB</span><p>SANIT Coffee & Bar</p></div><span>กาแฟที่อยากให้คุณรู้สึกใกล้บ้าน</span><a href="#menu">เปิดเมนูอีกครั้ง ↑</a></footer>

    {cart.length > 0 && <div className="customer-cart-bar"><div><span>{itemCount} รายการในรายการของคุณ</span><strong>{money.format(total)}</strong></div><button onClick={() => setShowSummary(true)}>ดูและสรุปรายการ</button></div>}
    {showSummary && <aside className="customer-summary-sheet" aria-label="สรุปรายการ"><div className="customer-summary-sheet-head"><div><span className="customer-kicker">YOUR ORDER</span><h2>สรุปรายการ</h2></div><button onClick={() => setShowSummary(false)} aria-label="ปิดสรุปรายการ">ปิด</button></div><div className="service-toggle"><button className={serviceType === 'dine_in' ? 'selected' : ''} onClick={() => setServiceType('dine_in')}>รับประทานที่ร้าน</button><button className={serviceType === 'takeaway' ? 'selected' : ''} onClick={() => setServiceType('takeaway')}>กลับบ้าน</button></div><div className="customer-summary-items">{cart.length ? cart.map((item) => <div className="customer-row" key={item.clientItemId}><div><strong>{item.product.name_th}</strong><small>{selectedModifierNames(item) || `${money.format(itemUnitPrice(item))} ต่อรายการ`}</small></div><div className="quantity-control"><button onClick={() => changeQuantity(item.clientItemId, -1)} aria-label={`ลดจำนวน ${item.product.name_th}`}>−</button><span>{item.quantity}</span><button onClick={() => changeQuantity(item.clientItemId, 1)} aria-label={`เพิ่มจำนวน ${item.product.name_th}`}>+</button></div><strong>{money.format(itemLineTotal(item))}</strong></div>) : <div className="customer-empty">ยังไม่มีรายการ</div>}</div><div className="customer-total"><span>ยอดรวม</span><strong>{money.format(total)}</strong></div><div className="qr-placeholder">QR Payment<br /><small>ชำระเงินที่จอพนักงานเมื่อสรุปรายการ</small></div></aside>}
  </main>;
}
