import { money } from "@/lib/format";
import type { OrderDetail } from "@/lib/queries";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";

export async function OrderProgress({ order: o, isBuyer }: { order: OrderDetail; isBuyer: boolean }) {
  const t = await getT();
  const steps: [string, string, boolean][] = [
    [t("Paid"), o.paid_at ? t.day(o.paid_at) : t("Not yet"), !!o.paid_at],
    [t("Shipped"), o.shipped_at ? t.day(o.shipped_at) : t("Not yet"), !!o.shipped_at],
    [t("Delivered"), o.delivered_at ? t.day(o.delivered_at) : o.estimated_arrival ? t("Expected {date}", { date: t.day(o.estimated_arrival) }) : t("Not yet"), !!o.delivered_at],
    [isBuyer ? t("Supplier paid") : t("You're paid"), o.completed_at ? t.day(o.completed_at) : t("After delivery"), !!o.completed_at],
  ];
  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {steps.map(([title, note, done]) => (
        <li key={title} className="flex flex-col gap-1.5">
          <span aria-hidden className={`h-1.5 rounded-full ${done ? "bg-brand" : "bg-line"}`} />
          <b className={`text-[15px] ${done ? "" : "text-muted"}`}>{title}<span className="sr-only">{done ? t(", done") : t(", not done")}</span></b>
          <span className="text-[13px] text-muted">{note}</span>
        </li>
      ))}
    </ol>
  );
}

export function itemRows(o: OrderDetail, t: T): [string, string][] {
  return o.items.map((i) => [`${i.quantity} × ${money(i.unit_price_cents)} ${t.keep(i.title)} (${t.keep(i.unit)})`, money(i.quantity * i.unit_price_cents)]);
}

export async function ShippingCard({ order: o }: { order: OrderDetail }) {
  const t = await getT();
  return (
    <section className="card flex flex-col gap-2 text-[15px]">
      <h2 className="text-xl">{t("Shipping")}</h2>
      {o.ship_to && <address className="not-italic text-muted"><bdi>{o.ship_to.business}</bdi><br /><bdi>{o.ship_to.street}</bdi><br /><bdi>{o.ship_to.city}, {o.ship_to.state} {o.ship_to.zip}</bdi><br /><bdi>{o.ship_to.phone}</bdi></address>}
      {o.carrier ? <p><bdi>{o.carrier}</bdi>{o.tracking_number && <> · {t("tracking")} <b className="break-all"><bdi>{o.tracking_number}</bdi></b></>}</p> : <p className="text-muted">{t("Not shipped yet")}</p>}
    </section>
  );
}
