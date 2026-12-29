"use client";
import Link from "@/components/link";
import { useState } from "react";
import { money } from "@/lib/format";
import { priceBands, priceFor } from "@/lib/pricing";
import type { Variant } from "@/lib/queries";
import { Lines } from "./lines";
import { ActionForm } from "./action-form";
import { addToCart } from "@/app/actions/cart";
import { useT } from "@/lib/i18n/client";

export function BuyBox({ productId, variant, inStock, leadTimeDays }: { productId: string; variant: Variant; inStock: number; leadTimeDays: number }) {
  const t = useT();
  const min = variant.min_order_qty;
  const [typed, setTyped] = useState(String(min));
  const qty = Math.max(1, Math.floor(Number(typed)) || 1);
  const price = priceFor(variant, qty);
  const bands = priceBands(variant, t);
  const current = bands.findLast((b) => b.min_qty <= qty);
  const problem =
    inStock < min ? t("Out of stock right now.") : qty < min ? t("The minimum order is {n}.", { n: min }) : qty > inStock ? t("Only {n} in stock.", { n: inStock.toLocaleString("en-US") }) : null;
  const step = (by: number) => setTyped(String(Math.min(Math.max(min, qty + by), Math.max(min, inStock))));
  const stepButton = "h-11 w-11 bg-paper text-xl transition-colors duration-200 active:bg-mint";

  return (
    <section aria-label={t("Price and quantity")} className="card flex flex-col gap-5">
      <p className="flex flex-wrap items-baseline gap-2"><span className="font-display text-[40px] font-bold leading-none">{money(price.unit)}</span><span className="text-muted">{t("per {title} at this quantity", { title: variant.title })}</span></p>
      {bands.length > 1 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">{t("Buy more, pay less for each")}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {bands.map((b) => (
              <button key={b.min_qty} type="button" onClick={() => setTyped(String(Math.max(min, b.min_qty)))} aria-pressed={b === current}
                className={`press rounded-[10px] border px-3 py-2.5 text-start ${b === current ? "border-brand bg-brand text-white" : "border-line bg-paper"}`}>
                <span className="block text-[13px]">{b.label}</span><b>{money(b.unit_price_cents)}</b>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <label htmlFor="qty" className="font-semibold">{t("Quantity")}</label>
        <div className="flex items-center overflow-hidden rounded-[10px] border border-field">
          <button type="button" aria-label={t("One fewer")} onClick={() => step(-1)} className={stepButton}>−</button>
          <input id="qty" inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, "").slice(0, 7))} className="h-11 w-20 text-center font-bold outline-offset-[-3px]" />
          <button type="button" aria-label={t("One more")} onClick={() => step(1)} className={stepButton}>+</button>
        </div>
        <span className={`text-sm font-semibold ${problem ? "text-rust" : "text-brand"}`} role="status">
          {problem ?? (leadTimeDays === 1 ? t("{n} in stock, ready to ship in 1 day", { n: inStock.toLocaleString("en-US") }) : t("{n} in stock, ready to ship in {days} days", { n: inStock.toLocaleString("en-US"), days: leadTimeDays }))}
        </span>
      </div>
      <div className="border-t border-line pt-4">
        <Lines totalLabel={t("You pay")} total={money(price.total)} rows={[
          [`${qty.toLocaleString("en-US")} × ${money(price.unit)}`, money(price.goods)],
          [t("Shipping within the US"), price.shipping ? money(price.shipping) : t("Free")],
          [t("Marketplace fees"), "$0.00", true],
        ]} />
        <p className="mt-2 text-[13px] text-muted">{t("This is the full price. Nothing is added at checkout.")}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        {problem ? <button type="button" disabled className="btn flex-1">{t("Buy now")}</button>
          : <Link href={`/checkout?product=${productId}&qty=${qty}`} className="btn flex-1 whitespace-nowrap">{t("Buy now: {amount}", { amount: money(price.total) })}</Link>}
        {!problem && (
          <ActionForm action={addToCart} submit={t("Add to cart")} buttonClass="btn-quiet whitespace-nowrap" className="min-w-40 flex-1" after={<Link href="/cart" className="link">{t("See your cart")}</Link>}>
            <input type="hidden" name="variant" value={variant.id} /><input type="hidden" name="quantity" value={qty} />
          </ActionForm>
        )}
      </div>
      <p className="text-[13px] text-muted">{t("Need a large amount or custom packaging?")}{" "}<Link href={`/products/${productId}/quote?qty=${qty}`} className="link">{t("Ask for a quote")}</Link>{" "}{t("and you'll get an offer with the same full breakdown.")}</p>
    </section>
  );
}
