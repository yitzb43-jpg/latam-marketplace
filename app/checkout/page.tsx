import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { checkout } from "@/app/actions/orders";
import { ActionForm } from "@/components/action-form";
import { Empty, Lines, Photo, Shield } from "@/components/ui";
import { requireCompany } from "@/lib/auth";
import { US_STATES } from "@/lib/config";
import { money } from "@/lib/format";
import { priceFor } from "@/lib/pricing";
import { getProduct, isId, listQuotes } from "@/lib/queries";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Checkout" };

type Summary = { title: string; unit: string; supplier: string; image: string | null; qty: number; unitPrice: number; goods: number; shipping: number; total: number; hidden: Record<string, string>; back: string };

export default async function Checkout({ searchParams }: { searchParams: Promise<{ product?: string; qty?: string; quote?: string }> }) {
  const params = await searchParams;
  const session = await requireCompany(`/checkout?${new URLSearchParams(params as Record<string, string>)}`);
  if (!session.canBuy) return <div className="page"><Empty title="This account is for selling" href="/supplier" action="Go to your supplier page">To buy, sign up with a buying account.</Empty></div>;

  let s: Summary;
  if (isId(params.quote)) {
    const [q] = await listQuotes(params.quote);
    if (!q || q.buyer.id !== session.company.id || q.status !== "quoted" || new Date(q.valid_until!) < new Date()) redirect(q ? `/quotes/${q.id}` : "/quotes");
    const goods = q.unit_price_cents! * q.quantity;
    s = { title: q.variant.product.title, unit: q.variant.title, supplier: q.supplier.display_name, image: q.variant.product.image_url, qty: q.quantity, unitPrice: q.unit_price_cents!, goods, shipping: q.shipping_cents!, total: goods + q.shipping_cents!, hidden: { quote: q.id }, back: `/quotes/${q.id}` };
  } else {
    if (!params.product) redirect("/products");
    const { product, variant } = await getProduct(params.product);
    const qty = Math.max(variant.min_order_qty, Math.floor(Number(params.qty)) || 1);
    const p = priceFor(variant, qty);
    s = { title: product.title, unit: variant.title, supplier: product.supplier.display_name, image: product.image_url, qty, unitPrice: p.unit, goods: p.goods, shipping: p.shipping, total: p.total, hidden: { variant: variant.id, quantity: String(qty) }, back: `/products/${product.id}` };
  }

  // Fill in the last address this company used.
  const { data: last } = await supabaseAdmin().from("orders").select("ship_to").eq("buyer_company_id", session.company.id).not("ship_to", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const a = (last?.ship_to ?? {}) as Record<string, string>;

  return (
    <div className="page max-w-5xl">
      <Link href={s.back} className="link text-sm">Back</Link>
      <h1 className="title">Checkout</h1>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <ActionForm action={checkout} submit={`Continue to payment: ${money(s.total)}`} className="card">
          {Object.entries({ ...s.hidden, expected_total: String(s.total), key: crypto.randomUUID() }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <h2 className="text-xl">Where should it go?</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="label">Business name<input name="business" autoComplete="organization" defaultValue={a.business ?? session.company.display_name} required className="field" /></label>
            <label className="label">Contact phone<input name="phone" type="tel" autoComplete="tel" defaultValue={a.phone} required className="field" /></label>
            <label className="label sm:col-span-2">Street address<input name="street" autoComplete="street-address" defaultValue={a.street} required className="field" /></label>
            <label className="label">City<input name="city" autoComplete="address-level2" defaultValue={a.city} required className="field" /></label>
            <div className="grid grid-cols-2 gap-4">
              <label className="label">State<select name="state" autoComplete="address-level1" defaultValue={a.state ?? ""} required className="field"><option value="">Choose</option>{US_STATES.map((x) => <option key={x}>{x}</option>)}</select></label>
              <label className="label">ZIP<input name="zip" inputMode="numeric" autoComplete="postal-code" defaultValue={a.zip} required className="field" /></label>
            </div>
          </div>
          <p className="text-sm text-muted">Next, we set your items aside so nobody else can buy them while you pay.</p>
        </ActionForm>
        <aside className="flex flex-col gap-4">
          <OrderSummary {...s} />
          <Shield title="Protected until delivery">{s.supplier} is paid only after your order arrives.</Shield>
        </aside>
      </div>
    </div>
  );
}

function OrderSummary(s: Summary) {
  return (
    <section className="card flex flex-col gap-4">
      <h2 className="text-xl">Order summary</h2>
      <div className="flex items-center gap-3"><Photo src={s.image} alt={s.title} className="size-16 shrink-0 rounded-[10px]" /><div><b className="text-[15px]">{s.title}</b><p className="text-sm text-muted">{s.supplier} · {s.qty} × {s.unit}</p></div></div>
      <Lines totalLabel="Total" total={money(s.total)} rows={[[`${s.qty} × ${money(s.unitPrice)}`, money(s.goods)], ["Shipping", s.shipping ? money(s.shipping) : "Free"], ["Marketplace fees", "$0.00", true]]} />
    </section>
  );
}
