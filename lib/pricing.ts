// The same price rules as unit_price_for() and shipping_for() in the database, so pages can
// show the full total instantly. The database always recalculates at checkout and refuses the
// order if its total differs from the one shown here.
import type { T } from "./i18n/translate";

export type Tier = { min_qty: number; unit_price_cents: number };
export type Priced = {
  unit_price_cents: number;
  shipping_base_cents: number;
  shipping_per_unit_cents: number;
  free_shipping_min_qty: number | null;
  price_tiers: Tier[];
};

export function priceFor(v: Priced, qty: number) {
  const tier = v.price_tiers.filter((t) => t.min_qty <= qty).sort((a, b) => b.min_qty - a.min_qty)[0];
  const unit = tier?.unit_price_cents ?? v.unit_price_cents;
  const free = v.free_shipping_min_qty != null && qty >= v.free_shipping_min_qty;
  const shipping = free ? 0 : v.shipping_base_cents + v.shipping_per_unit_cents * qty;
  return { unit, goods: unit * qty, shipping, total: unit * qty + shipping };
}

export function priceBands(v: Priced, t: T) {
  const steps = [{ min_qty: 1, unit_price_cents: v.unit_price_cents }, ...v.price_tiers].sort((a, b) => a.min_qty - b.min_qty);
  return steps.map((s, i) => {
    const next = steps[i + 1]?.min_qty;
    const label = next ? (next - 1 === s.min_qty ? `${s.min_qty}` : t("{from} to {to}", { from: s.min_qty, to: next - 1 })) : t("{n} or more", { n: s.min_qty });
    return { ...s, label };
  });
}
