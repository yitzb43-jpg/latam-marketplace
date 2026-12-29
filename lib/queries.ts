// Reads used by more than one page. Unless noted, they run as the visitor, so row level
// security decides what comes back.
import { notFound } from "next/navigation";
import { requireCompany } from "./auth";
import { getLang, getSampleWords, sampleTitlesMatching } from "./i18n/server";
import type { Priced } from "./pricing";
import { supabaseAdmin } from "./supabase/admin";
import { supabaseForUser } from "./supabase/server";

export type Variant = Priced & { id: string; title: string; sku: string; min_order_qty: number; stock_levels: { available: number }[] };
export type ListedProduct = {
  id: string; title: string; description: string | null; category: string | null; status: string;
  image_url: string | null; origin_country: string | null; ships_from: string | null; lead_time_days: number;
  supplier: { id: string; display_name: string; country: string; city: string | null; description: string | null; is_sample: boolean };
  product_variants: Variant[];
};

const PRODUCT = `id, title, description, category, status, image_url, origin_country, ships_from, lead_time_days,
  supplier:companies!supplier_id(id, display_name, country, city, description, is_sample),
  product_variants(id, title, sku, unit_price_cents, min_order_qty, shipping_base_cents, shipping_per_unit_cents,
    free_shipping_min_qty, price_tiers(min_qty, unit_price_cents), stock_levels(available))`;

async function inTheirWords(products: ListedProduct[]) {
  const say = await getSampleWords();
  return products.map((p) => (!p.supplier?.is_sample ? p : {
    ...p, title: say(p.title), description: say(p.description), supplier: { ...p.supplier, description: say(p.supplier.description) },
    product_variants: p.product_variants.map((v) => ({ ...v, title: say(v.title) })),
  }));
}

export const PAGE_SIZE = 24;
export async function findProducts(o: { q?: string; category?: string; origin?: string; supplierId?: string; page?: number; limit?: number }) {
  const db = await supabaseForUser();
  const lang = await getLang();
  const size = o.limit ?? PAGE_SIZE;
  const from = ((o.page ?? 1) - 1) * size;
  let query = db.from("products").select(PRODUCT, { count: "exact" }).eq("status", "active").order("created_at", { ascending: false }).order("id").range(from, from + size - 1);
  // Every word must appear in the name. Characters with a special meaning in a search are dropped.
  for (const word of (o.q ?? "").replace(/[%_\\*(),"]/g, " ").split(/\s+/).filter(Boolean).slice(0, 6)) {
    const samples = lang === "es" ? sampleTitlesMatching(word).map((t) => `,title.eq."${t}"`).join("") : "";
    query = query.or(`title.ilike."%${word}%",description.ilike."%${word}%",category.ilike."%${word}%"${samples}`);
  }
  if (o.category) query = query.eq("category", o.category);
  if (o.origin) query = query.eq("origin_country", o.origin);
  if (o.supplierId) query = query.eq("supplier_id", o.supplierId);
  const { data, error, count } = await query;
  if (error) throw error;
  return { products: await inTheirWords(data as unknown as ListedProduct[]), count: count ?? 0 };
}

// The live products behind the lines of a cart.
export async function productsByVariant(variantIds: string[]) {
  const { data, error } = await (await supabaseForUser()).from("products")
    .select(PRODUCT.replace("product_variants(", "product_variants!inner(")).eq("status", "active").in("product_variants.id", variantIds);
  if (error) throw error;
  return inTheirWords(data as unknown as ListedProduct[]);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId = (id: unknown): id is string => typeof id === "string" && UUID.test(id);

export async function getProduct(id: string) {
  if (!isId(id)) notFound();
  const { data, error } = await (await supabaseForUser()).from("products").select(PRODUCT).eq("id", id).maybeSingle();
  if (error) throw error;
  const [product] = await inTheirWords(data ? [data as unknown as ListedProduct] : []);
  if (!product?.product_variants[0] || !product.supplier) notFound();
  const variant = product.product_variants[0];
  return { product, variant, inStock: variant.stock_levels.reduce((n, s) => n + s.available, 0) };
}

export type OrderDetail = {
  id: string; number: number; status: string; subtotal_cents: number; shipping_cents: number; platform_fee_cents: number;
  total_cents: number; currency: string; hold_expires_at: string; payment_processing: boolean; problem_note: string | null;
  carrier: string | null; tracking_number: string | null; estimated_arrival: string | null; created_at: string;
  paid_at: string | null; shipped_at: string | null; delivered_at: string | null; completed_at: string | null;
  ship_to: { business: string; phone: string; street: string; city: string; state: string; zip: string } | null;
  buyer: { id: string; display_name: string }; supplier: { id: string; display_name: string; payouts_enabled: boolean };
  items: OrderItem[];
};
export type OrderItem = { variantId: string; quantity: number; unit_price_cents: number; unit: string; productId: string; title: string; image_url: string | null };

const ORDER = `id, number, status, subtotal_cents, shipping_cents, platform_fee_cents, total_cents, currency, hold_expires_at,
  payment_processing, problem_note, carrier, tracking_number, estimated_arrival, created_at, paid_at, shipped_at,
  delivered_at, completed_at, ship_to,
  buyer:companies!buyer_company_id(id, display_name), supplier:companies!supplier_company_id(id, display_name, payouts_enabled),
  order_items(quantity, unit_price_cents, variant:product_variants(id, title, product:products(id, title, image_url)))`;

type Raw = Omit<OrderDetail, "items"> & {
  order_items: { quantity: number; unit_price_cents: number; variant: { id: string; title: string; product: { id: string; title: string; image_url: string | null } } }[];
};
function tidy(raw: unknown): OrderDetail {
  const { order_items, ...o } = raw as Raw;
  const items = new Map<string, OrderItem>();
  for (const { quantity, unit_price_cents, variant: v } of order_items) {
    const same = items.get(v.id);
    // One product can be filled from two warehouses, which makes two rows.
    if (same) same.quantity += quantity;
    else items.set(v.id, { variantId: v.id, quantity, unit_price_cents, unit: v.title, productId: v.product.id, title: v.product.title, image_url: v.product.image_url });
  }
  return { ...o, items: [...items.values()] };
}

// First asks as the visitor which orders they may see, then loads those with full details
// (so an order still shows its product after the supplier takes it off sale).
export async function listOrders(side: "buyer" | "supplier", companyId: string) {
  const { data: visible, error } = await (await supabaseForUser())
    .from("orders").select("id").eq(`${side}_company_id`, companyId).order("number", { ascending: false }).limit(200);
  if (error) throw error;
  return forReading(await loadOrders(visible.map((o) => o.id)));
}

async function forReading(orders: OrderDetail[]) {
  const say = await getSampleWords();
  return orders.map((o) => ({ ...o, items: o.items.map((i) => ({ ...i, title: say(i.title), unit: say(i.unit) })) }));
}

export async function getOrder(id: string) {
  const session = await requireCompany(`/orders/${id}`);
  if (!isId(id)) notFound();
  const { data } = await (await supabaseForUser()).from("orders").select("id").eq("id", id).maybeSingle();
  if (!data) notFound();
  const [order] = await forReading(await loadOrders([id]));
  return { session, order, isBuyer: order.buyer.id === session.company.id };
}

// No permission check of its own: pass only ids the person is allowed to see.
export async function loadOrders(ids: string[]) {
  if (!ids.length) return [];
  const { data, error } = await supabaseAdmin().from("orders").select(ORDER).in("id", ids).order("number", { ascending: false });
  if (error) throw error;
  return data.map(tidy);
}

export type QuoteDetail = {
  id: string; number: number; status: string; quantity: number; ship_to_zip: string | null; request_note: string | null;
  unit_price_cents: number | null; shipping_cents: number | null; offer_note: string | null; valid_until: string | null;
  order_id: string | null; created_at: string; variant_id: string;
  buyer: { id: string; display_name: string }; supplier: { id: string; display_name: string };
  variant: { title: string; unit_price_cents: number; product: { id: string; title: string; image_url: string | null } };
};

export async function listQuotes(id?: string) {
  const { data: visible, error } = await supabaseForUser().then((db) => {
    const q = db.from("quotes").select("id").order("number", { ascending: false }).limit(200);
    return id ? q.eq("id", id) : q;
  });
  if (error) throw error;
  const say = await getSampleWords();
  return (await loadQuotes(visible.map((q) => q.id))).map((q) => ({
    ...q, variant: { ...q.variant, title: say(q.variant.title), product: { ...q.variant.product, title: say(q.variant.product.title) } },
  }));
}

// No permission check of its own: pass only ids the person is allowed to see.
export async function loadQuotes(ids: string[]) {
  if (!ids.length) return [];
  const { data, error } = await supabaseAdmin()
    .from("quotes")
    .select(`id, number, status, quantity, ship_to_zip, request_note, unit_price_cents, shipping_cents, offer_note, valid_until, order_id, created_at, variant_id,
      buyer:companies!buyer_company_id(id, display_name), supplier:companies!supplier_company_id(id, display_name),
      variant:product_variants(title, unit_price_cents, product:products(id, title, image_url))`)
    .in("id", ids).order("number", { ascending: false });
  if (error) throw error;
  return data as unknown as QuoteDetail[];
}

export async function getMessages(subject: { order_id: string } | { quote_id: string }) {
  const [column, id] = Object.entries(subject)[0];
  const { data, error } = await (await supabaseForUser())
    .from("messages").select("id, body, created_at, sender_company_id").eq(column, id).order("id").limit(500);
  if (error) throw error;
  return data;
}
