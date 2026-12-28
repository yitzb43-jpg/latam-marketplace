import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { closeQuote, sendOffer } from "@/app/actions/quotes";
import { ActionForm } from "@/components/action-form";
import { Conversation } from "@/components/conversation";
import { Lines } from "@/components/ui";
import { requireCompany } from "@/lib/auth";
import { day, fromCents, money, QUOTE_STATUS } from "@/lib/format";
import { isId, listQuotes } from "@/lib/queries";

export const metadata: Metadata = { title: "Quote" };

export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { company } = await requireCompany(`/quotes/${id}`);
  const [q] = isId(id) ? await listQuotes(id) : [];
  if (!q) notFound();
  const buying = q.buyer.id === company.id;
  const live = q.status === "open" || q.status === "quoted";
  const expired = q.status === "quoted" && new Date(q.valid_until!) < new Date();
  const goods = (q.unit_price_cents ?? 0) * q.quantity;
  return (
    <div className="page max-w-3xl">
      <Link href="/quotes" className="link text-sm">All quotes</Link>
      <div><h1 className="title">{q.quantity} × {q.variant.product.title}</h1><p className="text-muted">Quote #{q.number} · {buying ? q.supplier.display_name : q.buyer.display_name} · {expired ? "Offer expired" : QUOTE_STATUS[q.status]}</p></div>
      <section className="card flex flex-col gap-1">
        <h2 className="text-xl">The request</h2>
        <p>{q.quantity} × {q.variant.title}, shipped to ZIP {q.ship_to_zip}</p>
        {q.request_note && <p className="whitespace-pre-line text-muted">{q.request_note}</p>}
        <p className="text-sm text-muted">Listed price: {money(q.variant.unit_price_cents)} each</p>
      </section>
      {q.unit_price_cents !== null && (
        <section className="card flex flex-col gap-4">
          <h2 className="text-xl">{buying ? "The supplier's offer" : "Your offer"}</h2>
          <Lines totalLabel={buying ? "You pay" : "Buyer pays"} total={money(goods + q.shipping_cents!)} rows={[[`${q.quantity} × ${money(q.unit_price_cents)}`, money(goods)], ["Shipping", q.shipping_cents ? money(q.shipping_cents) : "Free"], ["Marketplace fees for the buyer", "$0.00", true]]} />
          {q.offer_note && <p className="whitespace-pre-line text-muted">{q.offer_note}</p>}
          {q.status === "quoted" && <p className="text-sm text-muted">{expired ? "This offer expired" : "Good until"} {day(q.valid_until)}</p>}
          {buying && q.status === "quoted" && !expired && <Link href={`/checkout?quote=${q.id}`} className="btn">Accept and pay {money(goods + q.shipping_cents!)}</Link>}
          {buying && q.order_id && <Link href={`/orders/${q.order_id}`} className="btn">See the order</Link>}
        </section>
      )}
      {!buying && live && (
        <ActionForm action={sendOffer} submit={q.status === "open" ? "Send offer" : "Update offer"} className="card">
          <h2 className="text-xl">{q.status === "open" ? "Send your price" : "Change your offer"}</h2>
          <input type="hidden" name="quote" value={q.id} />
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="label">Price per {q.variant.title} ($)<input name="unit_price" inputMode="decimal" required defaultValue={fromCents(q.unit_price_cents)} className="field" /></label>
            <label className="label">Shipping, total ($)<input name="shipping" inputMode="decimal" required defaultValue={fromCents(q.shipping_cents)} className="field" /></label>
            <label className="label">Good for (days)<input name="valid_days" inputMode="numeric" defaultValue={14} required className="field" /></label>
          </div>
          <label className="label">Note to the buyer (optional)<textarea name="note" rows={3} maxLength={2000} defaultValue={q.offer_note ?? ""} className="field" /></label>
          <p className="text-sm text-muted">Make sure you have {q.quantity} in stock on your product page, or the buyer can&apos;t check out.</p>
        </ActionForm>
      )}
      {live && <form action={closeQuote}><input type="hidden" name="quote" value={q.id} /><button className="link">{buying ? "Cancel this request" : "Decline this request"}</button></form>}
      <Conversation subject={{ quote_id: q.id }} me={company.id} other={buying ? q.supplier.display_name : q.buyer.display_name} />
    </div>
  );
}
