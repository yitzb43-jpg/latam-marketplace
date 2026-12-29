import Link from "@/components/link";
import { notFound } from "next/navigation";
import { closeQuote, sendOffer } from "@/app/actions/quotes";
import { ActionForm } from "@/components/action-form";
import { Conversation } from "@/components/conversation";
import { Lines } from "@/components/ui";
import { requireCompany } from "@/lib/auth";
import { fromCents, money, QUOTE_STATUS } from "@/lib/format";
import { isId, listQuotes } from "@/lib/queries";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Quote");

export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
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
      <Link href="/quotes" className="link text-sm">{t("All quotes")}</Link>
      <div><h1 className="title">{q.quantity} × <bdi>{q.variant.product.title}</bdi></h1><p className="text-muted">{t("Quote #{number}", { number: q.number })} · <bdi>{buying ? q.supplier.display_name : q.buyer.display_name}</bdi> · {expired ? t("Offer expired") : t(QUOTE_STATUS[q.status])}</p></div>
      <section className="card flex flex-col gap-1">
        <h2 className="text-xl">{t("The request")}</h2>
        <p>{t("{quantity} × {unit}, shipped to ZIP {shipToZip}", { quantity: q.quantity, unit: q.variant.title, shipToZip: q.ship_to_zip ?? "" })}</p>
        {q.request_note && <p className="whitespace-pre-line text-muted" dir="auto">{q.request_note}</p>}
        <p className="text-sm text-muted">{t("Listed price: {amount} each", { amount: money(q.variant.unit_price_cents) })}</p>
      </section>
      {q.unit_price_cents !== null && (
        <section className="card flex flex-col gap-4">
          <h2 className="text-xl">{buying ? t("The supplier's offer") : t("Your offer")}</h2>
          <Lines totalLabel={buying ? t("You pay") : t("Buyer pays")} total={money(goods + q.shipping_cents!)} rows={[[`${q.quantity} × ${money(q.unit_price_cents)}`, money(goods)], [t("Shipping"), q.shipping_cents ? money(q.shipping_cents) : t("Free")], [t("Marketplace fees for the buyer"), "$0.00", true]]} />
          {q.offer_note && <p className="whitespace-pre-line text-muted" dir="auto">{q.offer_note}</p>}
          {q.status === "quoted" && <p className="text-sm text-muted">{expired ? t("This offer expired {date}", { date: t.day(q.valid_until) }) : t("Good until {date}", { date: t.day(q.valid_until) })}</p>}
          {buying && q.status === "quoted" && !expired && <Link href={`/checkout?quote=${q.id}`} className="btn">{t("Accept and pay {amount}", { amount: money(goods + q.shipping_cents!) })}</Link>}
          {buying && q.order_id && <Link href={`/orders/${q.order_id}`} className="btn">{t("See the order")}</Link>}
        </section>
      )}
      {!buying && live && (
        <ActionForm action={sendOffer} submit={q.status === "open" ? t("Send offer") : t("Update offer")} className="card">
          <h2 className="text-xl">{q.status === "open" ? t("Send your price") : t("Change your offer")}</h2>
          <input type="hidden" name="quote" value={q.id} />
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="label">{t("Price per {unit} ($)", { unit: q.variant.title })}<input name="unit_price" inputMode="decimal" required defaultValue={fromCents(q.unit_price_cents)} className="field" /></label>
            <label className="label">{t("Shipping, total ($)")}<input name="shipping" inputMode="decimal" required defaultValue={fromCents(q.shipping_cents)} className="field" /></label>
            <label className="label">{t("Good for (days)")}<input name="valid_days" inputMode="numeric" defaultValue={14} required className="field" /></label>
          </div>
          <label className="label">{t("Note to the buyer (optional)")}<textarea name="note" rows={3} maxLength={2000} defaultValue={q.offer_note ?? ""} className="field" /></label>
          <p className="text-sm text-muted">{t("Make sure you have {quantity} in stock on your product page, or the buyer can't check out.", { quantity: q.quantity })}</p>
        </ActionForm>
      )}
      {live && <form action={closeQuote}><input type="hidden" name="quote" value={q.id} /><button className="link">{buying ? t("Cancel this request") : t("Decline this request")}</button></form>}
      <Conversation subject={{ quote_id: q.id }} me={company.id} other={buying ? q.supplier.display_name : q.buyer.display_name} />
    </div>
  );
}
