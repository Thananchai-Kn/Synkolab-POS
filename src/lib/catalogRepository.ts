import { supabase } from './supabase';
import { localApiRequest } from './localApi';
import type { ModifierGroup, Product } from '../types/pos';

type ModifierRow = {
  product_id: string;
  group_id: string;
  group_name_th: string;
  group_name_en: string;
  min_select: number;
  max_select: number;
  modifier_id: string;
  modifier_name_th: string;
  modifier_name_en: string;
  price_delta: number;
  sort_order: number;
};

function groupModifiers(rows: ModifierRow[]): Map<string, ModifierGroup[]> {
  const grouped = new Map<string, Map<string, ModifierGroup>>();
  for (const row of rows) {
    if (!grouped.has(row.product_id)) grouped.set(row.product_id, new Map());
    const productGroups = grouped.get(row.product_id)!;
    if (!productGroups.has(row.group_id)) productGroups.set(row.group_id, {
      id: row.group_id,
      name_th: row.group_name_th,
      name_en: row.group_name_en,
      min_select: Number(row.min_select),
      max_select: Number(row.max_select),
      options: [],
    });
    productGroups.get(row.group_id)!.options.push({
      id: row.modifier_id,
      name_th: row.modifier_name_th,
      name_en: row.modifier_name_en,
      price_delta: Number(row.price_delta),
      sort_order: Number(row.sort_order),
    });
  }
  return new Map([...grouped.entries()].map(([productId, groups]) => [productId, [...groups.values()].map((group) => ({ ...group, options: group.options.sort((a, b) => a.sort_order - b.sort_order) }))]));
}

export async function loadCatalog(branchId: string): Promise<Product[]> {
  if (!supabase) {
    const products = await localApiRequest<Array<{ id: string; sku: string; name_th: string; name_en: string; category: string | null; price: number }>>(`/products?branch_id=${branchId}`);
    const modifiers = await localApiRequest<ModifierRow[]>(`/modifiers?branch_id=${branchId}`).catch(() => []);
    const modifierMap = groupModifiers(modifiers);
    return products.map((product) => ({ id: product.id, sku: product.sku, name_th: product.name_th, name_en: product.name_en, image_path: null, price: Number(product.price), category: product.category ?? 'อื่น ๆ', modifierGroups: modifierMap.get(product.id) ?? [] }));
  }

  const now = new Date().toISOString();
  const productsQuery = await supabase
    .from('products')
    .select('id, sku, name_th, name_en, image_path, category_id')
    .eq('active', true)
    .order('sku');
  if (productsQuery.error) throw productsQuery.error;

  const products = productsQuery.data ?? [];
  const productIds = products.map((product) => product.id);
  const categoryIds = products.map((product) => product.category_id).filter((id): id is string => Boolean(id));
  const categoriesQuery = categoryIds.length
    ? await supabase.from('categories').select('id, name_th').in('id', categoryIds)
    : { data: [], error: null };
  if (categoriesQuery.error) throw categoriesQuery.error;
  const categoryNames = new Map((categoriesQuery.data ?? []).map((category) => [category.id, category.name_th]));

  const pricesQuery = await supabase
    .from('product_prices')
    .select('product_id, price, effective_from, effective_to')
    .eq('branch_id', branchId)
    .lte('effective_from', now)
    .order('effective_from', { ascending: false });
  if (pricesQuery.error) throw pricesQuery.error;

  const productModifierGroupsQuery = productIds.length
    ? await supabase.from('product_modifier_groups').select('product_id, modifier_group_id').in('product_id', productIds)
    : { data: [], error: null };
  if (productModifierGroupsQuery.error) throw productModifierGroupsQuery.error;
  const modifierGroupIds = (productModifierGroupsQuery.data ?? []).map((row) => row.modifier_group_id);
  const modifierGroupsQuery = modifierGroupIds.length
    ? await supabase.from('modifier_groups').select('id, name_th, name_en, min_select, max_select').in('id', modifierGroupIds).eq('active', true)
    : { data: [], error: null };
  if (modifierGroupsQuery.error) throw modifierGroupsQuery.error;
  const modifiersQuery = modifierGroupIds.length
    ? await supabase.from('modifiers').select('id, modifier_group_id, name_th, name_en, price_delta, sort_order').in('modifier_group_id', modifierGroupIds).eq('active', true).order('sort_order')
    : { data: [], error: null };
  if (modifiersQuery.error) throw modifiersQuery.error;
  const groupsByProduct = new Map<string, ModifierGroup[]>();
  for (const link of productModifierGroupsQuery.data ?? []) {
    const group = (modifierGroupsQuery.data ?? []).find((entry) => entry.id === link.modifier_group_id);
    if (!group) continue;
    const options = (modifiersQuery.data ?? []).filter((entry) => entry.modifier_group_id === group.id).map((entry) => ({ id: entry.id, name_th: entry.name_th, name_en: entry.name_en, price_delta: Number(entry.price_delta), sort_order: entry.sort_order }));
    groupsByProduct.set(link.product_id, [...(groupsByProduct.get(link.product_id) ?? []), { id: group.id, name_th: group.name_th, name_en: group.name_en, min_select: group.min_select, max_select: group.max_select, options }]);
  }

  const prices = new Map<string, number>();
  for (const price of pricesQuery.data ?? []) {
    if ((!price.effective_to || price.effective_to > now) && !prices.has(price.product_id)) prices.set(price.product_id, Number(price.price));
  }

  return products.flatMap((product) => {
    const price = prices.get(product.id);
    return price === undefined ? [] : [{
      id: product.id,
      sku: product.sku,
      name_th: product.name_th,
      name_en: product.name_en,
      image_path: product.image_path,
      price,
      category: categoryNames.get(product.category_id) ?? 'อื่น ๆ',
      modifierGroups: groupsByProduct.get(product.id) ?? [],
    }];
  });
}
