"use client";
import Link from "next/link";
import { useState } from "react";
import { money } from "@/lib/format";
import { priceBands, priceFor } from "@/lib/pricing";
import type { Variant } from "@/lib/queries";
import { Lines } from "./ui";

export function BuyBox({ productId, variant, inStock, leadTimeDays }: { productId: string; variant: Variant; inStock: number; leadTimeDays: number }) {
  const min = variant.min_order_qty;
  const [typed, setTyped] = useState(String(min));
  const qty = Math.max(1, Math.floor(Number(typed)) || 1);
  const price = priceFor(variant, qty);
  const bands = priceBands(variant);
  const current = bands.findLast((b) => b.min_qty <= qty);
  const problem =
    inStock < min ? "Out of stock right now." : qty < min ? `The minimum order is ${min}.` : qty > inStock ? `Only ${inStock.toLocaleString("en-US")} in stock.` : null;
  const step = (by: number) => setTyped(String(Math.min(Math.max(min, qty + by), Math.max(min, inStock))));
  const stepButton = "h-11 w-11 bg-paper text-xl transition-colors duration-200 active:bg-mint";

  return (
    <section aria-label="Price and quantity" className="card flex flex-col gap-5">
      <p className="flex flex-wrap items-baseline gap-2"><span className="font-display text-[40px] font-bold leading-none">{money(price.unit)}</span><span className="text-muted">per {variant.title} at this quantity</span></p>
      {bands.length > 1 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">Buy more, pay less for each</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {bands.map((b) => (
              <button key={b.min_qty} type="button" onClick={() => setTyped(String(Math.max(min, b.min_qty)))} aria-pressed={b === current}
                className={`press rounded-[10px] border px-3 py-2.5 text-left ${b === current ? "border-brand bg-brand text-white" : "border-line bg-paper"}`}>
                <span className="block text-[13px]">{b.label}</span><b>{money(b.unit_price_cents)}</b>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <label htmlFor="qty" className="font-semibold">Quantity</label>
        <div className="flex items-center overflow-hidden rounded-[10px] border border-field">
          <button type="button" aria-label="One fewer" onClick={() => step(-1)} className={stepButton}>−</button>
          <input id="qty" inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, "").slice(0, 7))} className="h-11 w-20 text-center font-bold outline-offset-[-3px]" />
          <button type="button" aria-label="One more" onClick={() => step(1)} className={stepButton}>+</button>
        </div>
        <span className={`text-sm font-semibold ${problem ? "text-rust" : "text-brand"}`} role="status">
          {problem ?? `${inStock.toLocaleString("en-US")} in stock, ready to ship in ${leadTimeDays} ${leadTimeDays === 1 ? "day" : "days"}`}
        </span>
      </div>
      <div className="border-t border-line pt-4">
        <Lines totalLabel="You pay" total={money(price.total)} rows={[
          [`${qty.toLocaleString("en-US")} × ${money(price.unit)}`, money(price.goods)],
          ["Shipping within the US", price.shipping ? money(price.shipping) : "Free"],
          ["Marketplace fees", "$0.00", true],
        ]} />
        <p className="mt-2 text-[13px] text-muted">This is the full price. Nothing is added at checkout.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        {problem ? <button type="button" disabled className="btn flex-1">Buy now</button>
          : <Link href={`/checkout?product=${productId}&qty=${qty}`} className="btn flex-1 whitespace-nowrap">Buy now: {money(price.total)}</Link>}
        <Link href={`/products/${productId}/quote?qty=${qty}`} className="btn-quiet flex-1 whitespace-nowrap">Ask for a quote</Link>
      </div>
      <p className="text-[13px] text-muted">Need a large amount or custom packaging? Ask for a quote and you&apos;ll get an offer with the same full breakdown.</p>
    </section>
  );
}
