import type { Metadata } from "next";
import Link from "next/link";
import { cancelPaid, confirmDelivery, leaveReview, reportProblem, shipOrder } from "@/app/actions/orders";
import { ActionForm } from "@/components/action-form";
import { Conversation } from "@/components/conversation";
import { OrderProgress, ShippingCard } from "@/components/order-parts";
import { CheckAgain } from "@/components/pay";
import { Lines, Shield, Stars } from "@/components/ui";
import { day, money, ORDER_STATUS } from "@/lib/format";
import { getOrder } from "@/lib/queries";
import { supabaseForUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Order" };

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paid?: string }> }) {
  const { order: o, isBuyer, session } = await getOrder((await params).id);
  const justPaid = (await searchParams).paid === "1";
  const id = <input type="hidden" name="order" value={o.id} />;
  const total = money(o.total_cents);
  const holding = o.status === "pending_payment" && !o.payment_processing && new Date(o.hold_expires_at) > new Date();
  const { data: review } = await (await supabaseForUser()).from("reviews").select("rating, body").eq("order_id", o.id).maybeSingle();
  const lines: [string, string, boolean?][] = [
    [`${o.item.quantity} × ${money(o.item.unit_price_cents)} ${o.item.title} (${o.item.unit})`, money(o.subtotal_cents)],
    ["Shipping", o.shipping_cents ? money(o.shipping_cents) : "Free"],
  ];

  return (
    <div className="page max-w-4xl">
      <Link href={isBuyer ? "/orders" : "/supplier/orders"} className="link text-sm">All orders</Link>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="title">Order #{o.number}</h1>
        <p className="text-muted">Placed {day(o.created_at)} · {isBuyer ? o.supplier.display_name : o.buyer.display_name} · {total}</p>
      </div>

      <section className="card flex flex-col gap-5" aria-label="Order progress">
        <OrderProgress order={o} isBuyer={isBuyer} />

        {o.status === "pending_payment" && isBuyer && (
          <Next title={o.payment_processing ? "Your bank payment is on its way" : justPaid ? "Checking your payment" : holding ? "Finish paying to place this order" : "The time to pay ran out"}>
            {o.payment_processing ? "Bank transfers take about 4 business days to clear. Your items stay set aside, and we'll update this page when it's done."
              : justPaid ? "This usually takes a few seconds." : holding ? "Your items are set aside for you for a few more minutes." : "Your items are going back on sale. You haven't been charged."}
            {justPaid && !o.payment_processing && <CheckAgain />}
            {holding && !justPaid && <div className="mt-3"><Link href={`/checkout/${o.id}`} className="btn">Pay {total}</Link></div>}
          </Next>
        )}
        {o.status === "cancelled" && <Next title="This order was cancelled">It wasn&apos;t paid in time, so nothing was charged. <Link href={`/products/${o.item.productId}`} className="link">Buy it again</Link></Next>}
        {o.status === "refund_required" && <Next title="Refund in progress">The full {total} is going back to {isBuyer ? "you" : "the buyer"}.</Next>}
        {o.status === "refunded" && <Next title="Refunded">The full {total} was returned to {isBuyer ? "you. Banks can take a few days to show it" : "the buyer"}.</Next>}

        {o.status === "paid" && isBuyer && (
          <Next title="The supplier is preparing your order">
            We&apos;ll show the tracking details here when it ships. Changed your mind? You can cancel until then.
            <ActionForm action={cancelPaid} submit="Cancel and refund" buttonClass="btn-warn btn-small self-start" className="mt-3" confirm={`Cancel this order and refund ${total}?`}>{id}</ActionForm>
          </Next>
        )}
        {o.status === "paid" && !isBuyer && (
          <Next title="Ready to ship">
            <p>The buyer has paid. Send the goods, then fill this in.</p>
            <ActionForm action={shipOrder} submit="Mark as shipped" className="mt-4">
              {id}
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="label">Carrier<input name="carrier" required placeholder="DHL, UPS, freight" className="field" /></label>
                <label className="label">Tracking number<input name="tracking" className="field" /></label>
                <label className="label">Expected arrival<input name="eta" type="date" required className="field" /></label>
              </div>
            </ActionForm>
            <ActionForm action={cancelPaid} submit="I can't fulfil this order" buttonClass="btn-warn btn-small self-start" className="mt-4" confirm={`Cancel this order? The buyer gets ${total} back.`}>{id}</ActionForm>
          </Next>
        )}

        {o.status === "shipped" && isBuyer && (
          <Next title="Has your order arrived?">
            <p>Check it over, then confirm. {o.estimated_arrival && `It's expected by ${day(o.estimated_arrival)}.`} Confirming pays the supplier.</p>
            <div className="mt-4 grid items-start gap-4 sm:grid-cols-2">
              <ActionForm action={confirmDelivery} submit="Yes, everything's good" confirm={`Confirm the order arrived and pay ${o.supplier.display_name}?`}>{id}</ActionForm>
              <details><summary className="btn-warn w-full">Something&apos;s wrong</summary>
                <ActionForm action={reportProblem} submit="Report the problem" buttonClass="btn-warn" className="mt-4">{id}
                  <label className="label">What&apos;s wrong?<textarea name="note" rows={4} required maxLength={2000} className="field" /></label>
                </ActionForm>
              </details>
            </div>
          </Next>
        )}
        {o.status === "shipped" && !isBuyer && <Next title="On its way">You&apos;ll be paid when the buyer confirms it arrived, or automatically a few days after the expected arrival date.</Next>}
        {o.status === "disputed" && <Next title="A problem is being reviewed">The payment is on hold until it&apos;s settled. You can message each other below.{o.problem_note && <blockquote className="mt-2 border-l border-field pl-3 italic">{o.problem_note}</blockquote>}</Next>}
        {(o.status === "delivered" || o.status === "completed") && (
          <Next title={isBuyer ? "Thanks for confirming" : o.status === "completed" ? "You've been paid" : "The order arrived"}>
            {isBuyer ? <>Your order is complete. <Link href={`/products/${o.item.productId}`} className="link">Buy again</Link></>
              : o.status === "completed" ? "The payment is on its way to your bank account."
              : o.supplier.payouts_enabled ? "Your payment is being sent." : <>Set up your bank details to receive your payment. <Link href="/supplier/payouts" className="link">Set up payouts</Link></>}
          </Next>
        )}
      </section>

      {isBuyer && ["delivered", "completed"].includes(o.status) && (review ? (
        <section className="card flex flex-col gap-1"><h2 className="text-xl">Your review</h2><Stars rating={review.rating} />{review.body && <p>{review.body}</p>}</section>
      ) : (
        <ActionForm action={leaveReview} submit="Post review" buttonClass="btn-quiet btn-small self-start" className="card">{id}
          <h2 className="text-xl">How was it?</h2>
          <label className="label max-w-xs">Rating<select name="rating" required defaultValue="" className="field"><option value="">Choose</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} {n === 1 ? "star" : "stars"}</option>)}</select></label>
          <label className="label">Tell other buyers about it (optional)<textarea name="body" rows={3} maxLength={2000} className="field" /></label>
        </ActionForm>
      ))}

      <div className="grid items-start gap-5 md:grid-cols-2">
        <section className="card flex flex-col gap-3">
          <h2 className="text-xl">{isBuyer ? "What you pay" : "What you earn"}</h2>
          {isBuyer ? <Lines rows={[...lines, ["Marketplace fees", "$0.00", true]]} totalLabel="Total" total={total} />
            : <Lines rows={[...lines, ["Marketplace fee", `−${money(o.platform_fee_cents)}`]]} totalLabel="You receive" total={money(o.total_cents - o.platform_fee_cents)} />}
        </section>
        <ShippingCard order={o} />
      </div>

      {o.paid_at && <Conversation subject={{ order_id: o.id }} me={session.company.id} other={isBuyer ? o.supplier.display_name : o.buyer.display_name} />}
      {isBuyer && ["paid", "shipped", "disputed"].includes(o.status) && <Shield title={`Your ${total} is protected`}>We&apos;re holding your payment. Status: {ORDER_STATUS[o.status].toLowerCase()}.</Shield>}
    </div>
  );
}

function Next({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="border-t border-line pt-5"><h2 className="text-lg">{title}</h2><div className="mt-1 text-[15px]">{children}</div></div>;
}
