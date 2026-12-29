import Link from "@/components/link";
import { redirect } from "next/navigation";
import { checkout } from "@/app/actions/orders";
import { ActionForm } from "@/components/action-form";
import { Empty, Lines, Photo, Shield } from "@/components/ui";
import { requireCompany } from "@/lib/auth";
import { US_STATES } from "@/lib/config";
import { formatItems, loadCart } from "@/lib/cart";
import { money } from "@/lib/format";
import { priceFor } from "@/lib/pricing";
import { getProduct, isId, listQuotes } from "@/lib/queries";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Checkout");

type Summary = {
  supplier: string; back: string; hidden: Record<string, string>; goods: number; shipping: number; total: number;
  lines: { title: string; unit: string; image: string | null; qty: number; unitPrice: number }[];
};

export default async function Checkout({ searchParams }: { searchParams: Promise<{ product?: string; qty?: string; quote?: string; cart?: string }> }) {
  const t = await getT();
  const params = await searchParams;
  const session = await requireCompany(`/checkout?${new URLSearchParams(params as Record<string, string>)}`);
  if (!session.canBuy) return <div className="page"><Empty title={t("This account is for selling")} href="/supplier" action={t("Go to your supplier page")}>{t("To buy, sign up with a buying account.")}</Empty></div>;

  let s: Summary;
  if (isId(params.quote)) {
    const [q] = await listQuotes(params.quote);
    if (!q || q.buyer.id !== session.company.id || q.status !== "quoted" || new Date(q.valid_until!) < new Date()) redirect(q ? `/quotes/${q.id}` : "/quotes");
    const goods = q.unit_price_cents! * q.quantity;
    s = {
      supplier: q.supplier.display_name, back: `/quotes/${q.id}`, hidden: { quote: q.id }, goods, shipping: q.shipping_cents!, total: goods + q.shipping_cents!,
      lines: [{ title: q.variant.product.title, unit: q.variant.title, image: q.variant.product.image_url, qty: q.quantity, unitPrice: q.unit_price_cents! }],
    };
  } else if (params.cart) {
    const group = (await loadCart()).groups.find((g) => g.supplier.id === params.cart);
    if (!group?.ready) redirect("/cart");
    s = {
      supplier: group.supplier.display_name, back: "/cart", goods: group.goods, shipping: group.shipping, total: group.total,
      hidden: { from: "cart", items: formatItems(group.lines.map((l) => ({ variantId: l.variant.id, quantity: l.quantity }))) },
      lines: group.lines.map((l) => ({ title: l.product.title, unit: l.variant.title, image: l.product.image_url, qty: l.quantity, unitPrice: l.price.unit })),
    };
  } else {
    if (!params.product) redirect("/products");
    const { product, variant } = await getProduct(params.product);
    const qty = Math.max(variant.min_order_qty, Math.floor(Number(params.qty)) || 1);
    const p = priceFor(variant, qty);
    s = {
      supplier: product.supplier.display_name, back: `/products/${product.id}`, hidden: { items: formatItems([{ variantId: variant.id, quantity: qty }]) },
      goods: p.goods, shipping: p.shipping, total: p.total, lines: [{ title: product.title, unit: variant.title, image: product.image_url, qty, unitPrice: p.unit }],
    };
  }

  // Fill in the last address this company used.
  const { data: last } = await supabaseAdmin().from("orders").select("ship_to").eq("buyer_company_id", session.company.id).not("ship_to", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const a = (last?.ship_to ?? {}) as Record<string, string>;

  return (
    <div className="page max-w-5xl">
      <Link href={s.back} className="link text-sm">{t("Back")}</Link>
      <h1 className="title">{t("Checkout")}</h1>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <ActionForm action={checkout} submit={t("Continue to payment: {amount}", { amount: money(s.total) })} className="card">
          {Object.entries({ ...s.hidden, expected_total: String(s.total), key: crypto.randomUUID() }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <h2 className="text-xl">{t("Where should it go?")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="label">{t("Business name")}<input name="business" autoComplete="organization" defaultValue={a.business ?? session.company.display_name} required className="field" /></label>
            <label className="label">{t("Contact phone")}<input name="phone" type="tel" autoComplete="tel" defaultValue={a.phone} required className="field" /></label>
            <label className="label sm:col-span-2">{t("Street address")}<input name="street" autoComplete="street-address" defaultValue={a.street} required className="field" /></label>
            <label className="label">{t("City")}<input name="city" autoComplete="address-level2" defaultValue={a.city} required className="field" /></label>
            <div className="grid grid-cols-2 gap-4">
              <label className="label">{t("State")}<select name="state" autoComplete="address-level1" defaultValue={a.state ?? ""} required className="field"><option value="">{t("Choose")}</option>{US_STATES.map((x) => <option key={x}>{x}</option>)}</select></label>
              <label className="label">{t("ZIP")}<input name="zip" inputMode="numeric" autoComplete="postal-code" defaultValue={a.zip} required className="field" /></label>
            </div>
          </div>
          <p className="text-sm text-muted">{t("Next, we set your items aside so nobody else can buy them while you pay.")}</p>
        </ActionForm>
        <aside className="flex flex-col gap-4">
          <OrderSummary {...s} />
          <Shield title={t("Protected until delivery")}>{t("{supplier} is paid only after your order arrives.", { supplier: s.supplier })}</Shield>
        </aside>
      </div>
    </div>
  );
}

async function OrderSummary(s: Summary) {
  const t = await getT();
  return (
    <section className="card flex flex-col gap-4">
      <h2 className="text-xl">{t("Order summary")}</h2>
      <p className="text-sm text-muted">{t("Sold by {supplier}", { supplier: s.supplier })}</p>
      <ul className="flex flex-col gap-3">
        {s.lines.map((l, i) => (
          <li key={i} className="flex items-center gap-3"><Photo src={l.image} alt="" className="size-16 shrink-0 rounded-[10px]" /><div><b className="text-[15px]"><bdi>{l.title}</bdi></b><p className="text-sm text-muted">{t("{qty} × {amount} per {unit}", { qty: l.qty, amount: money(l.unitPrice), unit: l.unit })}</p></div></li>
        ))}
      </ul>
      <Lines totalLabel={t("Total")} total={money(s.total)} rows={[[t("Goods"), money(s.goods)], [t("Shipping"), s.shipping ? money(s.shipping) : t("Free")], [t("Marketplace fees"), "$0.00", true]]} />
    </section>
  );
}
