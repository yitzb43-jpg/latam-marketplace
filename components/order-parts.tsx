import { day } from "@/lib/format";
import type { OrderDetail } from "@/lib/queries";

export function OrderProgress({ order: o, isBuyer }: { order: OrderDetail; isBuyer: boolean }) {
  const steps: [string, string, boolean][] = [
    ["Paid", o.paid_at ? day(o.paid_at) : "Not yet", !!o.paid_at],
    ["Shipped", o.shipped_at ? day(o.shipped_at) : "Not yet", !!o.shipped_at],
    ["Delivered", o.delivered_at ? day(o.delivered_at) : o.estimated_arrival ? `Expected ${day(o.estimated_arrival)}` : "Not yet", !!o.delivered_at],
    [isBuyer ? "Supplier paid" : "You're paid", o.completed_at ? day(o.completed_at) : "After delivery", !!o.completed_at],
  ];
  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {steps.map(([title, note, done]) => (
        <li key={title} className="flex flex-col gap-1.5">
          <span aria-hidden className={`h-1.5 rounded-full ${done ? "bg-brand" : "bg-line"}`} />
          <b className={`text-[15px] ${done ? "" : "text-muted"}`}>{title}<span className="sr-only">{done ? ", done" : ", not done"}</span></b>
          <span className="text-[13px] text-muted">{note}</span>
        </li>
      ))}
    </ol>
  );
}

export function ShippingCard({ order: o }: { order: OrderDetail }) {
  return (
    <section className="card flex flex-col gap-2 text-[15px]">
      <h2 className="text-xl">Shipping</h2>
      {o.ship_to && <address className="not-italic text-muted">{o.ship_to.business}<br />{o.ship_to.street}<br />{o.ship_to.city}, {o.ship_to.state} {o.ship_to.zip}<br />{o.ship_to.phone}</address>}
      {o.carrier ? <p>{o.carrier}{o.tracking_number && <> · tracking <b className="break-all">{o.tracking_number}</b></>}</p> : <p className="text-muted">Not shipped yet</p>}
    </section>
  );
}
