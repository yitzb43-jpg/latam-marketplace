import Link from "@/components/link";
import { CartQuantity } from "@/components/cart-line";
import { Empty, Lines, Photo, Shield } from "@/components/ui";
import { loadCart, type CartLine } from "@/lib/cart";
import { money } from "@/lib/format";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Your cart");

export default async function Cart() {
  const t = await getT();
  const { groups, gone } = await loadCart();
  const problem = (l: CartLine) =>
    l.problem === "out_of_stock" ? t("Out of stock right now. Remove it to check out.")
      : l.problem === "too_many" ? t("Only {n} in stock.", { n: l.inStock.toLocaleString("en-US") })
      : l.problem === "too_few" ? t("The minimum order is {n}.", { n: l.variant.min_order_qty }) : null;
  return (
    <div className="page max-w-5xl">
      <h1 className="title">{t("Your cart")}</h1>
      {gone.length > 0 && <p role="status" className="rounded-lg bg-gold/30 p-3">{t("Something in your cart isn't sold anymore, so we left it out.")}</p>}
      {groups.length === 0 && <Empty title={t("Your cart is empty")} href="/products" action={t("Browse products")}>{t("Add products from as many suppliers as you like.")}</Empty>}
      {groups.length > 1 && <p className="text-muted">{t("Each supplier ships and is paid separately, so you check out once for each one.")}</p>}
      {groups.map((g) => (
        <section key={g.supplier.id} aria-label={g.supplier.display_name} className="grid items-start gap-4 lg:grid-cols-[1fr_340px]">
          <div className="card flex flex-col gap-4">
            <h2 className="text-xl"><Link href={`/suppliers/${g.supplier.id}`} className="text-ink"><bdi>{g.supplier.display_name}</bdi></Link></h2>
            <ul className="flex flex-col divide-y divide-line">
              {g.lines.map((l) => (
                <li key={l.variant.id} className="flex gap-4 py-4 first:pt-0 last:pb-0">
                  <Photo src={l.product.image_url} alt="" className="size-20 shrink-0 rounded-[10px]" />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex justify-between gap-3">
                      <div><Link href={`/products/${l.product.id}`} className="font-bold text-ink"><bdi>{l.product.title}</bdi></Link><p className="text-sm text-muted">{t("{amount} per {unit}", { amount: money(l.price.unit), unit: l.variant.title })}</p></div>
                      <b>{money(l.price.goods)}</b>
                    </div>
                    <CartQuantity key={`${l.variant.id}-${l.quantity}`} variantId={l.variant.id} quantity={l.quantity} name={l.product.title} />
                    {l.problem && <p role="alert" className="text-sm font-semibold text-rust">{problem(l)}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div className="card flex flex-col gap-4">
            <Lines totalLabel={t("Total")} total={money(g.total)} rows={[[t("Goods"), money(g.goods)], [t("Shipping"), g.shipping ? money(g.shipping) : t("Free")], [t("Marketplace fees"), "$0.00", true]]} />
            {g.ready ? <Link href={`/checkout?cart=${g.supplier.id}`} className="btn">{t("Check out: {amount}", { amount: money(g.total) })}</Link>
              : <button type="button" disabled className="btn">{t("Fix the items marked in red")}</button>}
          </div>
        </section>
      ))}
      {groups.length > 0 && <Shield title={t("Your payment is protected")}>{t("We hold your money until each order arrives.")}</Shield>}
    </div>
  );
}
