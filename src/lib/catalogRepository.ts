import { supabase } from './supabase';
import { localApiRequest } from './localApi';
import type { Product } from '../types/pos';

export async function loadCatalog(branchId: string): Promise<Product[]> {
  if (!supabase) {
    const products = await localApiRequest<Array<{ id: string; sku: string; name_th: string; name_en: string; category: string | null; price: number }>>(`/products?branch_id=${branchId}`);
    return products.map((product) => ({ id: product.id, sku: product.sku, name_th: product.name_th, name_en: product.name_en, image_path: null, price: Number(product.price), category: product.category ?? 'อื่น ๆ' }));
  }

  const now = new Date().toISOString();
  const productsQuery = await supabase
    .from('products')
    .select('id, sku, name_th, name_en, image_path, category_id')
    .eq('active', true)
    .order('sku');
  if (productsQuery.error) throw productsQuery.error;

  const products = productsQuery.data ?? [];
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
    }];
  });
}
