import Link from "@/components/link";
import { OrderList } from "@/components/order-list";
import { requireSupplier } from "@/lib/auth";
import { money } from "@/lib/format";
import { listOrders, listQuotes } from "@/lib/queries";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Selling");

export default async function Supplier() {
  const t = await getT();
  const { company } = await requireSupplier();
  const [orders, quotes] = await Promise.all([listOrders("supplier", company.id), listQuotes()]);
  const share = (list: typeof orders) => money(list.reduce((n, o) => n + o.total_cents - o.platform_fee_cents, 0));
  const toShip = orders.filter((o) => o.status === "paid");
  const toAnswer = quotes.filter((q) => q.status === "open" && q.supplier.id === company.id);
  const stats = [
    ["To ship", String(toShip.length), "/supplier/orders"],
    ["Quotes to answer", String(toAnswer.length), "/quotes"],
    ["Held until delivery", share(orders.filter((o) => ["paid", "shipped", "delivered", "disputed"].includes(o.status))), "/supplier/orders"],
    ["Paid out to you", share(orders.filter((o) => o.status === "completed")), "/supplier/payouts"],
  ];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="title"><bdi>{company.display_name}</bdi></h1><Link href="/supplier/products/new" className="btn">{t("Add a product")}</Link></div>
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">{stats.map(([name, value, href]) => <li key={name}><Link href={href} className="card block text-ink no-underline hover:border-brand"><span className="text-sm text-muted">{t(name)}</span><p className="font-display text-2xl font-bold">{value}</p></Link></li>)}</ul>
      {!company.payouts_enabled && <div className="card flex flex-wrap items-center justify-between gap-3"><p><b>{t("Tell us where to send your money.")}</b>{" "}{t("You need this before your first payout.")}</p><Link href="/supplier/payouts" className="btn-quiet btn-small">{t("Set up payouts")}</Link></div>}
      {toShip.length > 0 && <section className="flex flex-col gap-3"><h2 className="text-xl">{t("Ready to ship")}</h2><OrderList orders={toShip} side="supplier" /></section>}
    </>
  );
}
