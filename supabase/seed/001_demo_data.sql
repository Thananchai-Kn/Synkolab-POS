-- Demo data only. No credentials or auth users are created here.
insert into public.organizations (id, name, slug)
values ('00000000-0000-0000-0000-000000000001', 'SANIT Coffee & Bar', 'sanit-coffee-bar')
on conflict (id) do nothing;

insert into public.branches (id, organization_id, code, name, address)
values ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000001', 'MAIN', 'SANIT Coffee & Bar - Main', '')
on conflict (id) do nothing;

insert into public.terminals (id, branch_id, code, name, device_type)
values
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000101', 'T01', 'Staff POS 01', 'android_tablet'),
  ('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000101', 'CD01', 'Customer Display 01', 'customer_display')
on conflict (id) do nothing;

insert into public.categories (id, organization_id, name_th, name_en, sort_order)
values
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000000001', 'กาแฟ', 'Coffee', 1),
  ('00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-000000000001', 'เครื่องดื่ม', 'Beverage', 2),
  ('00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-000000000001', 'อาหารว่าง', 'Snack', 3)
on conflict (id) do nothing;

insert into public.products (id, organization_id, category_id, sku, name_th, name_en, description_th)
values
  ('00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000001001', 'COF-001', 'อเมริกาโน่', 'Americano', 'กาแฟดำคั่วกลาง'),
  ('00000000-0000-0000-0000-000000002002', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000001001', 'COF-002', 'ลาเต้', 'Latte', 'เอสเพรสโซ่และนม'),
  ('00000000-0000-0000-0000-000000002003', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000001002', 'BEV-001', 'ชาไทย', 'Thai Tea', 'ชาไทยสูตรของร้าน'),
  ('00000000-0000-0000-0000-000000002004', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000001003', 'SNK-001', 'ครัวซองต์เนยสด', 'Butter Croissant', 'อุ่นเสิร์ฟตามสั่ง')
on conflict (id) do nothing;

insert into public.product_prices (product_id, branch_id, price)
values
  ('00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-000000000101', 65),
  ('00000000-0000-0000-0000-000000002002', '00000000-0000-0000-0000-000000000101', 85),
  ('00000000-0000-0000-0000-000000002003', '00000000-0000-0000-0000-000000000101', 70),
  ('00000000-0000-0000-0000-000000002004', '00000000-0000-0000-0000-000000000101', 75)
on conflict (product_id, branch_id, effective_from) do nothing;

insert into public.modifier_groups (id, organization_id, name_th, name_en, min_select, max_select)
values
  ('00000000-0000-0000-0000-000000003001', '00000000-0000-0000-0000-000000000001', 'ขนาด', 'Size', 1, 1),
  ('00000000-0000-0000-0000-000000003002', '00000000-0000-0000-0000-000000000001', 'ตัวเลือกเพิ่มเติม', 'Extras', 0, 3)
on conflict (id) do nothing;

insert into public.modifiers (id, modifier_group_id, name_th, name_en, price_delta, sort_order)
values
  ('00000000-0000-0000-0000-000000004001', '00000000-0000-0000-0000-000000003001', 'ร้อน', 'Hot', 0, 1),
  ('00000000-0000-0000-0000-000000004002', '00000000-0000-0000-0000-000000003001', 'เย็น', 'Iced', 10, 2),
  ('00000000-0000-0000-0000-000000004003', '00000000-0000-0000-0000-000000003002', 'เพิ่มช็อต', 'Extra shot', 20, 1),
  ('00000000-0000-0000-0000-000000004004', '00000000-0000-0000-0000-000000003002', 'นมโอ๊ต', 'Oat milk', 15, 2)
on conflict (id) do nothing;

insert into public.product_modifier_groups (product_id, modifier_group_id)
values
  ('00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-000000003001'),
  ('00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-000000003002'),
  ('00000000-0000-0000-0000-000000002002', '00000000-0000-0000-0000-000000003001'),
  ('00000000-0000-0000-0000-000000002002', '00000000-0000-0000-0000-000000003002')
on conflict do nothing;

insert into public.suppliers (id, organization_id, code, name, contact_name, phone)
values
  ('00000000-0000-0000-0000-000000005001', '00000000-0000-0000-0000-000000000001', 'SUP-001', 'SANIT Coffee Supply', 'ฝ่ายจัดซื้อ', '', '')
on conflict (id) do nothing;

insert into public.inventory_items (id, organization_id, sku, name_th, name_en, unit, base_unit, purchase_unit, purchase_to_base, last_cost, average_cost, reorder_point, reorder_quantity, active)
values
  ('00000000-0000-0000-0000-000000006001', '00000000-0000-0000-0000-000000000001', 'ING-COFFEE-001', 'เมล็ดกาแฟคั่วกลาง', 'Medium Roast Coffee Beans', 'gram', 'gram', 'bag', 1000, 0.85, 0.85, 1000, 5000, true),
  ('00000000-0000-0000-0000-000000006002', '00000000-0000-0000-0000-000000000001', 'ING-MILK-001', 'นมสด', 'Fresh Milk', 'ml', 'ml', 'carton', 1000, 0.045, 0.045, 3000, 10000, true),
  ('00000000-0000-0000-0000-000000006003', '00000000-0000-0000-0000-000000000001', 'ING-TEA-001', 'ชาไทยผง', 'Thai Tea Powder', 'gram', 'gram', 'bag', 500, 0.32, 0.32, 500, 2500, true),
  ('00000000-0000-0000-0000-000000006004', '00000000-0000-0000-0000-000000000001', 'ING-CROISSANT-001', 'ครัวซองต์แช่แข็ง', 'Frozen Croissant', 'piece', 'piece', 'box', 24, 28, 28, 12, 48, true)
on conflict (id) do nothing;

insert into public.branch_inventory (branch_id, inventory_item_id, quantity_on_hand, reorder_point, average_cost)
values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000006001', 12000, 1000, 0.85),
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000006002', 18000, 3000, 0.045),
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000006003', 4000, 500, 0.32),
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000006004', 72, 12, 28)
on conflict (branch_id, inventory_item_id) do nothing;

insert into public.product_costs (product_id, branch_id, unit_cost, source)
values
  ('00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-000000000101', 8.50, 'recipe'),
  ('00000000-0000-0000-0000-000000002002', '00000000-0000-0000-0000-000000000101', 13.00, 'recipe'),
  ('00000000-0000-0000-0000-000000002003', '00000000-0000-0000-0000-000000000101', 7.50, 'recipe'),
  ('00000000-0000-0000-0000-000000002004', '00000000-0000-0000-0000-000000000101', 28.00, 'manual')
on conflict (product_id, branch_id, effective_from) do nothing;

insert into public.expense_categories (id, organization_id, name_th, name_en)
values
  ('00000000-0000-0000-0000-000000007001', '00000000-0000-0000-0000-000000000001', 'ค่าวัตถุดิบ', 'Ingredients'),
  ('00000000-0000-0000-0000-000000007002', '00000000-0000-0000-0000-000000000001', 'ค่าสาธารณูปโภค', 'Utilities'),
  ('00000000-0000-0000-0000-000000007003', '00000000-0000-0000-0000-000000000001', 'ค่าใช้จ่ายทั่วไป', 'General Expenses')
on conflict (id) do nothing;
