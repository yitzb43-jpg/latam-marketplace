import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cancelUnpaid, payInTestMode } from "@/app/actions/orders";
import { HoldTimer, StripePay } from "@/components/pay";
import { Lines, Shield } from "@/components/ui";
import { siteUrl } from "@/lib/config";
import { money } from "@/lib/format";
import { getOrder } from "@/lib/queries";
import { payments } from "@/lib/payments";
import { startPayment } from "@/lib/services/orders";

export const metadata: Metadata = { title: "Pay" };

export default async function Pay({ params }: { params: Promise<{ id: string }> }) {
  const { order, isBuyer } = await getOrder((await params).id);
  if (!isBuyer || order.status !== "pending_payment" || order.payment_processing || new Date(order.hold_expires_at) < new Date()) redirect(`/orders/${order.id}`);
  const payment = await startPayment(order);
  const amount = money(order.total_cents);
  return (
    <div className="page max-w-5xl">
      <h1 className="title">Pay for order #{order.number}</h1>
      <HoldTimer until={order.hold_expires_at} />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <section className="card flex flex-col gap-4">
          <h2 className="text-xl">How do you want to pay?</h2>
          {payments().name === "test" ? (
            <form action={payInTestMode} className="flex flex-col gap-3">
              <input type="hidden" name="order" value={order.id} />
              <p className="rounded-lg bg-gold/30 p-3">This site is in test mode. The button below pretends the payment went through. No card is needed and nothing is charged.</p>
              <button className="btn">Pay {amount} (test)</button>
            </form>
          ) : (
            <StripePay clientSecret={payment.clientSecret!} publishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""} label={`Pay ${amount}`} returnUrl={`${siteUrl()}/orders/${order.id}?paid=1`} />
          )}
          <form action={cancelUnpaid} className="text-center"><input type="hidden" name="order" value={order.id} /><button className="link">Cancel this order</button></form>
        </section>
        <aside className="flex flex-col gap-4">
          <section className="card flex flex-col gap-4">
            <h2 className="text-xl">{order.item.title}</h2>
            <Lines totalLabel="Total" total={amount} rows={[[`${order.item.quantity} × ${money(order.item.unit_price_cents)}`, money(order.subtotal_cents)], ["Shipping", order.shipping_cents ? money(order.shipping_cents) : "Free"], ["Marketplace fees", "$0.00", true]]} />
          </section>
          <Shield title="Protected until delivery">{order.supplier.display_name} is paid only after your order arrives.</Shield>
        </aside>
      </div>
    </div>
  );
}
