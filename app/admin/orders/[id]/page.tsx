import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decideProblem } from "@/app/actions/admin";
import { ActionForm } from "@/components/action-form";
import { OrderProgress, ShippingCard } from "@/components/order-parts";
import { requireAdmin } from "@/lib/auth";
import { dayTime, money, ORDER_STATUS } from "@/lib/format";
import { isId, loadOrders } from "@/lib/queries";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Order (admin)" };

export default async function AdminOrder({ params }: { params: Promise<{ id: string }> }) {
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
      <div><h1 className="title">Order #{o.number}</h1><p className="text-muted">{o.buyer.display_name} bought {o.item.quantity} × {o.item.title} from {o.supplier.display_name} for {money(o.total_cents)}. {ORDER_STATUS[o.status]}.</p></div>
      <section className="card"><OrderProgress order={o} isBuyer /></section>
      {o.status === "disputed" && (
        <section className="card flex flex-col gap-4">
          <h2 className="text-xl">{o.problem_note ? "The buyer reported a problem" : "The buyer's bank opened a dispute"}</h2>
          {o.problem_note ? <p className="whitespace-pre-line">{o.problem_note}</p> : <p>Answer it in your payment provider&apos;s dashboard. Don&apos;t refund it here as well, or the buyer could get the money twice.</p>}
          <div className="grid gap-5 sm:grid-cols-2">
            {o.problem_note && !paidOut && (
              <ActionForm action={decideProblem} submit={`Refund the buyer ${money(o.total_cents)}`} buttonClass="btn-warn" confirm="Refund the buyer in full?">
                {hidden}<input type="hidden" name="decision" value="refund" />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="restock" className="size-5 accent-brand" />The goods are coming back, so return them to stock</label>
              </ActionForm>
            )}
            <ActionForm action={decideProblem} submit="Settle it and pay the supplier" confirm="Pay the supplier for this order?">{hidden}<input type="hidden" name="decision" value="release" /></ActionForm>
          </div>
        </section>
      )}
      <div className="grid items-start gap-5 md:grid-cols-2">
        <section className="card"><h2 className="text-xl">Money log</h2><ul className="mt-2 flex flex-col gap-1.5">{ledger?.map((l) => <li key={l.id} className="flex justify-between gap-3"><span>{{ charge: "Buyer paid", refund: "Refunded", transfer: "Sent to supplier", transfer_reversal: "Taken back from supplier", platform_fee: "Your fee" }[l.kind as string]} <span className="text-sm text-muted">{dayTime(l.created_at)} ET</span></span><b>{money(l.amount_cents)}</b></li>)}{!ledger?.length && <li className="text-muted">No money has moved.</li>}</ul></section>
        <ShippingCard order={o} />
      </div>
      {messages && messages.length > 0 && <section className="card"><h2 className="text-xl">Messages</h2><ul className="mt-2 flex flex-col gap-3">{messages.map((m) => <li key={m.id}><b>{m.sender_company_id === o.buyer.id ? o.buyer.display_name : o.supplier.display_name}</b> <span className="text-sm text-muted">{dayTime(m.created_at)} ET</span><p className="whitespace-pre-line">{m.body}</p></li>)}</ul></section>}
    </>
  );
}
