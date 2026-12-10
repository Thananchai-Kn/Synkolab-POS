import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createOrder, syncPendingOrders } from './features/orders/orderRepository';
import type { CartItem, CreateOrderPayload, Product, ServiceType } from './types/pos';
import { isBackendConfigured } from './lib/supabase';
import { currentSession, onAuthChange, signIn, signOut } from './lib/auth';
import { loadCatalog } from './lib/catalogRepository';
import type { Session } from '@supabase/supabase-js';
import { StoreOperations } from './features/storeOperations/StoreOperations';
import { useSharedOrder } from './features/orders/sharedOrder';

const BRANCH_ID = '00000000-0000-0000-0000-000000000101';
const TERMINAL_ID = '00000000-0000-0000-0000-000000000201';

const demoProducts: Product[] = [
  { id: '00000000-0000-0000-0000-000000002001', sku: 'COF-001', name_th: 'อเมริกาโน่', name_en: 'Americano', price: 65, category: 'กาแฟ' },
  { id: '00000000-0000-0000-0000-000000002002', sku: 'COF-002', name_th: 'ลาเต้', name_en: 'Latte', price: 85, category: 'กาแฟ' },
  { id: '00000000-0000-0000-0000-000000002003', sku: 'BEV-001', name_th: 'ชาไทย', name_en: 'Thai Tea', price: 70, category: 'เครื่องดื่ม' },
  { id: '00000000-0000-0000-0000-000000002004', sku: 'SNK-001', name_th: 'ครัวซองต์เนยสด', name_en: 'Butter Croissant', price: 75, category: 'อาหารว่าง' },
];

const money = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 2 });

export function App() {
  const customerDisplay = new URLSearchParams(window.location.search).get('display') === 'customer';
  const storeOperations = new URLSearchParams(window.location.search).get('view') === 'operations';
  const [session, setSession] = useState<Session | null | undefined>(isBackendConfigured ? undefined : null);
  const [products, setProducts] = useState<Product[]>(demoProducts);
  const { order, updateCart, setServiceType, clearOrder } = useSharedOrder();
  const { cart, serviceType } = order;
  const [category, setCategory] = useState('ทั้งหมด');
  const [notice, setNotice] = useState('พร้อมรับออร์เดอร์');
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    if (!isBackendConfigured) return;
    let mounted = true;
    void currentSession().then((value) => { if (mounted) setSession(value); }).catch(() => { if (mounted) setSession(null); });
    const unsubscribe = onAuthChange((_event, value) => { if (mounted) setSession(value); });
    return () => { mounted = false; unsubscribe?.(); };
  }, []);

  useEffect(() => {
    if ((!isBackendConfigured && !import.meta.env.DEV) || (isBackendConfigured && !session)) return;
    void loadCatalog(BRANCH_ID).then((items) => {
      if (items.length) setProducts(items);
    }).catch(() => setNotice(isBackendConfigured ? 'โหลดเมนูจาก Supabase ไม่สำเร็จ ใช้เมนูสำรองชั่วคราว' : 'ยังไม่พบ Local DB ใช้เมนูสำรองชั่วคราว'));
  }, [session]);

  useEffect(() => {
    const setConnection = () => setOnline(navigator.onLine);
    window.addEventListener('online', setConnection);
    window.addEventListener('offline', setConnection);
    return () => {
      window.removeEventListener('online', setConnection);
      window.removeEventListener('offline', setConnection);
    };
  }, []);

  const categories = ['ทั้งหมด', ...new Set(products.map((product) => product.category))];
  const visibleProducts = category === 'ทั้งหมด' ? products : products.filter((product) => product.category === category);
  const total = useMemo(() => cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0), [cart]);

  function addProduct(product: Product) {
    updateCart((current) => {
      const existing = current.find((item) => item.product.id === product.id);
      if (existing) return current.map((item) => item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item);
      return [...current, { clientItemId: crypto.randomUUID(), product, quantity: 1, modifierIds: [], notes: '' }];
    });
    setNotice(`${product.name_th} เพิ่มในออร์เดอร์แล้ว`);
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
      branch_id: BRANCH_ID,
      terminal_id: TERMINAL_ID,
      service_type: serviceType,
      items: cart.map((item) => ({ product_id: item.product.id, quantity: item.quantity, modifier_ids: item.modifierIds, notes: item.notes })),
      payments: [{ client_payment_id: crypto.randomUUID(), method, amount: total, status: method === 'cash' ? 'confirmed' : 'pending' }],
    };
    const result = await createOrder(payload);
    clearOrder();
    setNotice(result.status === 'synced' ? 'บันทึกออร์เดอร์แล้ว' : 'บันทึกไว้ในเครื่อง รอซิงค์เมื่อออนไลน์');
  }

  async function sync() {
    const count = await syncPendingOrders();
    setNotice(count ? `ซิงค์ออร์เดอร์ ${count} รายการแล้ว` : 'ยังไม่มีออร์เดอร์ที่รอซิงค์');
  }

  if (isBackendConfigured && session === undefined) return <div className="loading-screen">กำลังตรวจสอบการเข้าสู่ระบบ</div>;
  if (isBackendConfigured && !session) return <LoginScreen />;

  if (storeOperations) return <StoreOperations />;
  if (customerDisplay) return <CustomerDisplay products={products} categories={categories} category={category} setCategory={setCategory} cart={cart} total={total} serviceType={serviceType} setServiceType={setServiceType} addProduct={addProduct} changeQuantity={changeQuantity} />;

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
            <div className="product-grid">{visibleProducts.map((product) => <button className="product-card" key={product.id} onClick={() => addProduct(product)}><div className="product-image">{product.image_path ? <img src={product.image_path} alt="" /> : <span>{product.sku}</span>}</div><div className="product-name">{product.name_th}</div><div className="product-name-en">{product.name_en}</div><div className="product-price">{money.format(product.price)}</div></button>)}</div>
          </section>
          <aside className="order-panel">
            <div className="order-heading"><div><span className="eyebrow">CURRENT ORDER</span><h2>ออร์เดอร์ใหม่</h2></div><button className="clear-button" onClick={clearOrder}>ล้าง</button></div>
            <div className="service-toggle"><button className={serviceType === 'dine_in' ? 'selected' : ''} onClick={() => setServiceType('dine_in')}>รับประทานที่ร้าน</button><button className={serviceType === 'takeaway' ? 'selected' : ''} onClick={() => setServiceType('takeaway')}>กลับบ้าน</button></div>
            <div className="cart-list">{cart.length ? cart.map((item) => <div className="cart-row" key={item.clientItemId}><div className="cart-info"><strong>{item.product.name_th}</strong><span>{money.format(item.product.price)} ต่อรายการ</span></div><div className="quantity-control"><button onClick={() => changeQuantity(item.clientItemId, -1)} aria-label="ลดจำนวน">−</button><span>{item.quantity}</span><button onClick={() => changeQuantity(item.clientItemId, 1)} aria-label="เพิ่มจำนวน">+</button></div><strong>{money.format(item.product.price * item.quantity)}</strong></div>) : <div className="empty-state">ยังไม่มีสินค้าในออร์เดอร์</div>}</div>
            <div className="order-summary"><div><span>ยอดรวม</span><strong>{money.format(total)}</strong></div><div><span>ส่วนลด</span><strong>{money.format(0)}</strong></div><div className="grand-total"><span>ยอดชำระ</span><strong>{money.format(total)}</strong></div></div>
            <div className="payment-actions"><button className="pay-button cash" disabled={!cart.length} onClick={() => checkout('cash')}>รับเงินสด</button><button className="pay-button qr" disabled={!cart.length} onClick={() => checkout('qr')}>QR Payment</button></div>
            <div className="notice">{notice}</div>
          </aside>
        </div>
      </section>
    </main>
  );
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
  const visibleProducts = category === 'ทั้งหมด' ? products : products.filter((product) => product.category === category);
  return <main className="customer-display">
    <header className="customer-header"><div><span className="brand-mark">SYNKOLAB</span><span className="brand-subtitle">SANIT Coffee & Bar</span></div><span className="customer-live-status"><span className="status-dot online" /> ออร์เดอร์อัปเดตแบบ Real-time</span></header>
    <div className="customer-layout">
      <section className="customer-menu">
        <div className="customer-copy"><span className="eyebrow">SANIT COFFEE & BAR</span><h1>เลือกเมนูของคุณ</h1><p>กดเพิ่มรายการได้ทันที รายการจะขึ้นที่จอพนักงานพร้อมกัน</p></div>
        <div className="customer-category-tabs" role="tablist" aria-label="หมวดหมู่เมนู">{categories.map((item) => <button key={item} className={category === item ? 'selected' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
        <div className="customer-product-grid">{visibleProducts.map((product) => <button className="customer-product-card" key={product.id} onClick={() => addProduct(product)}><div className="customer-product-image">{product.image_path ? <img src={product.image_path} alt="" /> : <span>{product.sku}</span>}</div><strong>{product.name_th}</strong><small>{product.name_en}</small><span>{money.format(product.price)}</span><em>เพิ่มรายการ</em></button>)}</div>
      </section>
      <aside className="customer-order-panel" aria-live="polite">
        <div className="customer-order-heading"><div><span className="eyebrow">YOUR ORDER</span><h2>รายการของคุณ</h2></div><span className="order-count">{cart.reduce((sum, item) => sum + item.quantity, 0)} รายการ</span></div>
        <div className="service-toggle"><button className={serviceType === 'dine_in' ? 'selected' : ''} onClick={() => setServiceType('dine_in')}>รับประทานที่ร้าน</button><button className={serviceType === 'takeaway' ? 'selected' : ''} onClick={() => setServiceType('takeaway')}>กลับบ้าน</button></div>
        <div className="customer-cart">{cart.length ? cart.map((item) => <div className="customer-row" key={item.clientItemId}><div><strong>{item.product.name_th}</strong><small>{money.format(item.product.price)} ต่อรายการ</small></div><div className="quantity-control"><button onClick={() => changeQuantity(item.clientItemId, -1)} aria-label={`ลดจำนวน ${item.product.name_th}`}>−</button><span>{item.quantity}</span><button onClick={() => changeQuantity(item.clientItemId, 1)} aria-label={`เพิ่มจำนวน ${item.product.name_th}`}>+</button></div><strong>{money.format(item.product.price * item.quantity)}</strong></div>) : <div className="customer-empty">เลือกเมนูจากด้านซ้ายเพื่อเริ่มออร์เดอร์</div>}</div>
        <div className="customer-total"><span>ยอดรวม</span><strong>{money.format(total)}</strong></div>
        <div className="qr-placeholder">QR Payment<br /><small>ชำระเงินที่จอพนักงานเมื่อสรุปรายการ</small></div>
      </aside>
    </div>
  </main>;
}
