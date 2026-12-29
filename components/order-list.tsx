import Link from "@/components/link";
import { money, orderName, ORDER_STATUS } from "@/lib/format";
import type { OrderDetail } from "@/lib/queries";
import { Photo } from "./ui";
import { getT } from "@/lib/i18n/server";

export async function OrderList({ orders, side, admin = false }: { orders: OrderDetail[]; side: "buyer" | "supplier"; admin?: boolean }) {
  const t = await getT();
  return (
    <ul className="flex flex-col gap-3">
      {orders.map((o) => (
        <li key={o.id}>
          <Link href={`/${admin ? "admin/orders" : "orders"}/${o.id}`} className="card flex flex-wrap items-center gap-4 text-ink no-underline hover:border-brand">
            <Photo src={o.items[0].image_url} alt="" className="size-14 shrink-0 rounded-[10px]" />
            <div className="min-w-48 flex-1"><b>{orderName(o, t)}</b><p className="text-sm text-muted"><bdi>#{o.number}</bdi> · <bdi dir={admin ? t.dir : undefined}>{admin ? t("{buyer} from {supplier}", { buyer: o.buyer.display_name, supplier: o.supplier.display_name }) : side === "buyer" ? o.supplier.display_name : o.buyer.display_name}</bdi> · <bdi dir={t.dir}>{t.day(o.created_at)}</bdi></p></div>
            <div className="text-end"><b>{money(o.total_cents)}</b><p className="text-sm font-semibold text-brand">{o.payment_processing ? t("Bank payment clearing") : t(ORDER_STATUS[o.status])}</p></div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
