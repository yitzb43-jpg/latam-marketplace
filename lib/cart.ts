// The shopping cart lives in a cookie, so it works before logging in. It only remembers what
// and how many: prices and stock are always read fresh, and checked again by the database.
import { cookies } from "next/headers";
import { cache } from "react";
import { priceFor } from "./pricing";
import { isId, productsByVariant, type ListedProduct, type Variant } from "./queries";

export type CartItem = { variantId: string; quantity: number };
export const MAX_LINES = 40;
export const MAX_QUANTITY = 1_000_000;

const goodItem = (i: CartItem) => isId(i.variantId) && Number.isInteger(i.quantity) && i.quantity > 0 && i.quantity <= MAX_QUANTITY;

// Text form: "<variant id>.<quantity>~<variant id>.<quantity>". Anything malformed is dropped.
export function parseItems(text: string | undefined): CartItem[] {
  const seen = new Set<string>();
  return (text ?? "").split("~").slice(0, MAX_LINES).map((part) => {
    const [variantId, quantity] = part.split(".");
    return { variantId, quantity: Number(quantity) };
  }).filter((i) => goodItem(i) && !seen.has(i.variantId) && seen.add(i.variantId));
}
export const formatItems = (items: CartItem[]) => items.map((i) => `${i.variantId}.${i.quantity}`).join("~");

export const readCart = cache(async () => parseItems((await cookies()).get("cart")?.value));

// Only inside a server action (cookies can't be changed while a page is being drawn).
export async function changeCart(change: (items: CartItem[]) => CartItem[]) {
  const jar = await cookies();
  const items = change(parseItems(jar.get("cart")?.value)).filter(goodItem);
  if (items.length > MAX_LINES) return false;
  jar.set("cart", formatItems(items), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 90,
  });
  return true;
}

export function addItems(items: CartItem[], more: CartItem[]) {
  const all = new Map(items.map((i) => [i.variantId, i.quantity]));
  for (const i of more) all.set(i.variantId, Math.min(MAX_QUANTITY, (all.get(i.variantId) ?? 0) + i.quantity));
  return [...all].map(([variantId, quantity]) => ({ variantId, quantity }));
}

export type CartLine = {
  product: ListedProduct; variant: Variant; quantity: number; inStock: number;
  price: ReturnType<typeof priceFor>; problem: "out_of_stock" | "too_many" | "too_few" | null;
};
export type CartGroup = {
  supplier: ListedProduct["supplier"]; lines: CartLine[]; goods: number; shipping: number; total: number; ready: boolean;
};

// The cart as people see it: one group per supplier, because each supplier is a separate order.
export async function loadCart(): Promise<{ groups: CartGroup[]; gone: string[] }> {
  const items = await readCart();
  if (!items.length) return { groups: [], gone: [] };
  const found = await productsByVariant(items.map((i) => i.variantId));
  const groups = new Map<string, CartGroup>();
  const gone: string[] = [];
  for (const { variantId, quantity } of items) {
    const product = found.find((p) => p.product_variants.some((v) => v.id === variantId));
    const variant = product?.product_variants.find((v) => v.id === variantId);
    if (!product || !variant || !product.supplier) { gone.push(variantId); continue; }
    const inStock = variant.stock_levels.reduce((n, s) => n + s.available, 0);
    const price = priceFor(variant, quantity);
    const problem = inStock < variant.min_order_qty ? "out_of_stock" : quantity > inStock ? "too_many" : quantity < variant.min_order_qty ? "too_few" : null;
    const g = groups.get(product.supplier.id) ?? { supplier: product.supplier, lines: [], goods: 0, shipping: 0, total: 0, ready: true };
    g.lines.push({ product, variant, quantity, inStock, price, problem });
    g.goods += price.goods; g.shipping += price.shipping; g.total += price.total;
    if (problem) g.ready = false;
    groups.set(product.supplier.id, g);
  }
  return { groups: [...groups.values()], gone };
}
