import Link from "@/components/link";
import { cancelPaid, confirmDelivery, leaveReview, reportProblem, shipOrder } from "@/app/actions/orders";
import { buyAgain } from "@/app/actions/cart";
import { ActionForm } from "@/components/action-form";
import { Conversation } from "@/components/conversation";
import { itemRows, OrderProgress, ShippingCard } from "@/components/order-parts";
import { CheckAgain } from "@/components/pay";
import { Lines, Shield, Stars } from "@/components/ui";
import { readCart } from "@/lib/cart";
import { money } from "@/lib/format";
import { getOrder } from "@/lib/queries";
import { supabaseForUser } from "@/lib/supabase/server";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Order");

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paid?: string }> }) {
  const t = await getT();
  const { order: o, isBuyer, session } = await getOrder((await params).id);
  const justPaid = (await searchParams).paid === "1";
  const id = <input type="hidden" name="order" value={o.id} />;
  const total = money(o.total_cents);
  const holding = o.status === "pending_payment" && !o.payment_processing && new Date(o.hold_expires_at) > new Date();
  const { data: review } = await (await supabaseForUser()).from("reviews").select("rating, body").eq("order_id", o.id).maybeSingle();
  const moreInCart = isBuyer && (o.status === "paid" || o.payment_processing) && (await readCart()).length > 0;
  const lines: [string, string, boolean?][] = [
    ...itemRows(o, t),
    [t("Shipping"), o.shipping_cents ? money(o.shipping_cents) : t("Free")],
  ];

  return (
    <div className="page max-w-4xl">
      <Link href={isBuyer ? "/orders" : "/supplier/orders"} className="link text-sm">{t("All orders")}</Link>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="title">{t("Order #{number}", { number: o.number })}</h1>
        <p className="text-muted">{t("Placed {date}", { date: t.day(o.created_at) })} · <bdi>{isBuyer ? o.supplier.display_name : o.buyer.display_name}</bdi> · <bdi>{total}</bdi></p>
      </div>

      {moreInCart && <p className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gold/30 p-4"><b>{t("You still have items in your cart from another supplier.")}</b><Link href="/cart" className="btn btn-small">{t("Go to your cart")}</Link></p>}

      <section className="card flex flex-col gap-5" aria-label={t("Order progress")}>
        <OrderProgress order={o} isBuyer={isBuyer} />

        {o.status === "pending_payment" && isBuyer && (
          <Next title={o.payment_processing ? t("Your bank payment is on its way") : justPaid ? t("Checking your payment") : holding ? t("Finish paying to place this order") : t("The time to pay ran out")}>
            {o.payment_processing ? t("Bank transfers take about 4 business days to clear. Your items stay set aside, and we'll update this page when it's done.")
              : justPaid ? t("This usually takes a few seconds.") : holding ? t("Your items are set aside for you for a few more minutes.") : t("Your items are going back on sale. You haven't been charged.")}
            {justPaid && !o.payment_processing && <CheckAgain />}
            {holding && !justPaid && <div className="mt-3"><Link href={`/checkout/${o.id}`} className="btn">{t("Pay {total}", { total })}</Link></div>}
          </Next>
        )}
        {o.status === "cancelled" && <Next title={t("This order was cancelled")}>{t("It wasn't paid in time, so nothing was charged.")}{" "}{isBuyer && <form action={buyAgain} className="mt-3">{id}<button className="btn-quiet btn-small">{t("Put it back in your cart")}</button></form>}</Next>}
        {o.status === "refund_required" && <Next title={t("Refund in progress")}>{isBuyer ? t("The full {total} is going back to you.", { total }) : t("The full {total} is going back to the buyer.", { total })}</Next>}
        {o.status === "refunded" && <Next title={t("Refunded")}>{isBuyer ? t("The full {total} was returned to you. Banks can take a few days to show it.", { total }) : t("The full {total} was returned to the buyer.", { total })}</Next>}

        {o.status === "paid" && isBuyer && (
          <Next title={t("The supplier is preparing your order")}>{t("We'll show the tracking details here when it ships. Changed your mind? You can cancel until then.")}<ActionForm action={cancelPaid} submit={t("Cancel and refund")} buttonClass="btn-warn btn-small self-start" className="mt-3" confirm={t("Cancel this order and refund {total}?", { total })}>{id}</ActionForm>
          </Next>
        )}
        {o.status === "paid" && !isBuyer && (
          <Next title={t("Ready to ship")}>
            <p>{t("The buyer has paid. Send the goods, then fill this in.")}</p>
            <ActionForm action={shipOrder} submit={t("Mark as shipped")} className="mt-4">
              {id}
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="label">{t("Carrier")}<input name="carrier" required placeholder={t("DHL, UPS, freight")} className="field" /></label>
                <label className="label">{t("Tracking number")}<input name="tracking" className="field" /></label>
                <label className="label">{t("Expected arrival")}<input name="eta" type="date" required className="field" /></label>
              </div>
            </ActionForm>
            <ActionForm action={cancelPaid} submit={t("I can't fulfil this order")} buttonClass="btn-warn btn-small self-start" className="mt-4" confirm={t("Cancel this order? The buyer gets {total} back.", { total })}>{id}</ActionForm>
          </Next>
        )}

        {o.status === "shipped" && isBuyer && (
          <Next title={t("Has your order arrived?")}>
            <p>{t("Check it over, then confirm.")}{" "}{o.estimated_arrival && t("It's expected by {date}.", { date: t.day(o.estimated_arrival) })}{" "}{t("Confirming pays the supplier.")}</p>
            <div className="mt-4 grid items-start gap-4 sm:grid-cols-2">
              <ActionForm action={confirmDelivery} submit={t("Yes, everything's good")} confirm={t("Confirm the order arrived and pay {supplier}?", { supplier: o.supplier.display_name })}>{id}</ActionForm>
              <details><summary className="btn-warn w-full">{t("Something's wrong")}</summary>
                <ActionForm action={reportProblem} submit={t("Report the problem")} buttonClass="btn-warn" className="mt-4">{id}
                  <label className="label">{t("What's wrong?")}<textarea name="note" rows={4} required maxLength={2000} className="field" /></label>
                </ActionForm>
              </details>
            </div>
          </Next>
        )}
        {o.status === "shipped" && !isBuyer && <Next title={t("On its way")}>{t("You'll be paid when the buyer confirms it arrived, or automatically a few days after the expected arrival date.")}</Next>}
        {o.status === "disputed" && <Next title={t("A problem is being reviewed")}>{t("The payment is on hold until it's settled. You can message each other below.")}{o.problem_note && <blockquote className="mt-2 border-s border-field ps-3 italic" dir="auto">{o.problem_note}</blockquote>}</Next>}
        {(o.status === "delivered" || o.status === "completed") && (
          <Next title={isBuyer ? t("Thanks for confirming") : o.status === "completed" ? t("You've been paid") : t("The order arrived")}>
            {isBuyer ? <>{t("Your order is complete.")}<form action={buyAgain} className="mt-3">{id}<button className="btn-quiet btn-small">{t("Buy again")}</button></form></>
              : o.status === "completed" ? t("The payment is on its way to your bank account.")
              : o.supplier.payouts_enabled ? t("Your payment is being sent.") : <>{t("Set up your bank details to receive your payment.")}{" "}<Link href="/supplier/payouts" className="link">{t("Set up payouts")}</Link></>}
          </Next>
        )}
      </section>

      {isBuyer && ["delivered", "completed"].includes(o.status) && (review ? (
        <section className="card flex flex-col gap-1"><h2 className="text-xl">{t("Your review")}</h2><Stars rating={review.rating} />{review.body && <p dir="auto">{review.body}</p>}</section>
      ) : (
        <ActionForm action={leaveReview} submit={t("Post review")} buttonClass="btn-quiet btn-small self-start" className="card">{id}
          <h2 className="text-xl">{t("How was it?")}</h2>
          {o.items.length > 1 && <label className="label max-w-md">{t("Which product?")}<select name="product" required defaultValue="" className="field"><option value="">{t("Choose")}</option>{o.items.map((i) => <option key={i.productId} value={i.productId}>{i.title}</option>)}</select></label>}
          <label className="label max-w-xs">{t("Rating")}<select name="rating" required defaultValue="" className="field"><option value="">{t("Choose")}</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} {n === 1 ? t("star") : t("stars")}</option>)}</select></label>
          <label className="label">{t("Tell other buyers about it (optional)")}<textarea name="body" rows={3} maxLength={2000} className="field" /></label>
        </ActionForm>
      ))}

      <div className="grid items-start gap-5 md:grid-cols-2">
        <section className="card flex flex-col gap-3">
          <h2 className="text-xl">{isBuyer ? t("What you pay") : t("What you earn")}</h2>
          {isBuyer ? <Lines rows={[...lines, [t("Marketplace fees"), "$0.00", true]]} totalLabel={t("Total")} total={total} />
            : <Lines rows={[...lines, [t("Marketplace fee"), `−${money(o.platform_fee_cents)}`]]} totalLabel={t("You receive")} total={money(o.total_cents - o.platform_fee_cents)} />}
        </section>
        <ShippingCard order={o} />
      </div>

      {o.paid_at && <Conversation subject={{ order_id: o.id }} me={session.company.id} other={isBuyer ? o.supplier.display_name : o.buyer.display_name} />}
      {isBuyer && ["paid", "shipped", "disputed"].includes(o.status) && <Shield title={t("Your {total} is protected", { total })}>{t("We're holding your payment.")}</Shield>}
    </div>
  );
}

function Next({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="border-t border-line pt-5"><h2 className="text-lg">{title}</h2><div className="mt-1 text-[15px]">{children}</div></div>;
}
