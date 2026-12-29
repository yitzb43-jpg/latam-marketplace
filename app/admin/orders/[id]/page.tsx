import { notFound } from "next/navigation";
import { decideProblem } from "@/app/actions/admin";
import { ActionForm } from "@/components/action-form";
import { itemRows, OrderProgress, ShippingCard } from "@/components/order-parts";
import { Lines } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { money, orderName, ORDER_STATUS } from "@/lib/format";
import { isId, loadOrders } from "@/lib/queries";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Order (admin)");

export default async function AdminOrder({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requireAdmin();
  const { id } = await params;
  const [o] = isId(id) ? await loadOrders([id]) : [];
  if (!o) notFound();
  const db = supabaseAdmin();
  const [{ data: ledger }, { data: messages }] = await Promise.all([
    db.from("ledger_entries").select("id, kind, amount_cents, created_at").eq("order_id", id).order("id"),
    db.from("messages").select("id, body, created_at, sender_company_id").eq("order_id", id).order("id"),
  ]);
  const paidOut = ledger?.some((l) => l.kind === "transfer");
  const hidden = <input type="hidden" name="order" value={id} />;
  return (
    <>
      <div><h1 className="title">{t("Order #{number}", { number: o.number })}</h1><p className="text-muted">{t("{buyer} bought {n} from {supplier} for {amount}.", { buyer: o.buyer.display_name, n: orderName(o, t), supplier: o.supplier.display_name, amount: money(o.total_cents) })}{" "}{t(ORDER_STATUS[o.status])}.</p></div>
      <section className="card"><OrderProgress order={o} isBuyer /></section>
      {o.status === "disputed" && (
        <section className="card flex flex-col gap-4">
          <h2 className="text-xl">{o.problem_note ? t("The buyer reported a problem") : t("The buyer's bank opened a dispute")}</h2>
          {o.problem_note ? <p className="whitespace-pre-line" dir="auto">{o.problem_note}</p> : <p>{t("Answer it in your payment provider's dashboard. Don't refund it here as well, or the buyer could get the money twice.")}</p>}
          <div className="grid gap-5 sm:grid-cols-2">
            {o.problem_note && !paidOut && (
              <ActionForm action={decideProblem} submit={t("Refund the buyer {amount}", { amount: money(o.total_cents) })} buttonClass="btn-warn" confirm={t("Refund the buyer in full?")}>
                {hidden}<input type="hidden" name="decision" value="refund" />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="restock" className="size-5 accent-brand" />{t("The goods are coming back, so return them to stock")}</label>
              </ActionForm>
            )}
            <ActionForm action={decideProblem} submit={t("Settle it and pay the supplier")} confirm={t("Pay the supplier for this order?")}>{hidden}<input type="hidden" name="decision" value="release" /></ActionForm>
          </div>
        </section>
      )}
      <div className="grid items-start gap-5 md:grid-cols-2">
        <section className="card"><h2 className="text-xl">{t("Money log")}</h2><ul className="mt-2 flex flex-col gap-1.5">{ledger?.map((l) => <li key={l.id} className="flex justify-between gap-3"><span>{t({ charge: "Buyer paid", refund: "Refunded", transfer: "Sent to supplier", transfer_reversal: "Taken back from supplier", platform_fee: "Your fee" }[l.kind as string]!)} <span className="text-sm text-muted">{t.dayTime(l.created_at)}{" "}{t("ET")}</span></span><b>{money(l.amount_cents)}</b></li>)}{!ledger?.length && <li className="text-muted">{t("No money has moved.")}</li>}</ul></section>
        <section className="card flex flex-col gap-3"><h2 className="text-xl">{t("Items")}</h2><Lines rows={[...itemRows(o, t), [t("Shipping"), money(o.shipping_cents)]]} totalLabel={t("Total")} total={money(o.total_cents)} /></section>
        <ShippingCard order={o} />
      </div>
      {messages && messages.length > 0 && <section className="card"><h2 className="text-xl">{t("Messages")}</h2><ul className="mt-2 flex flex-col gap-3">{messages.map((m) => <li key={m.id}><b>{m.sender_company_id === o.buyer.id ? o.buyer.display_name : o.supplier.display_name}</b> <span className="text-sm text-muted">{t.dayTime(m.created_at)}{" "}{t("ET")}</span><p className="whitespace-pre-line">{m.body}</p></li>)}</ul></section>}
    </>
  );
}
