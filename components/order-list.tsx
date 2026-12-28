import Link from "next/link";
import { day, money, ORDER_STATUS } from "@/lib/format";
import type { OrderDetail } from "@/lib/queries";
import { Photo } from "./ui";

export function OrderList({ orders, side, admin = false }: { orders: OrderDetail[]; side: "buyer" | "supplier"; admin?: boolean }) {
  return (
    <ul className="flex flex-col gap-3">
      {orders.map((o) => (
        <li key={o.id}>
          <Link href={`/${admin ? "admin/orders" : "orders"}/${o.id}`} className="card flex flex-wrap items-center gap-4 text-ink no-underline hover:border-brand">
            <Photo src={o.item.image_url} alt="" className="size-14 shrink-0 rounded-[10px]" />
            <div className="min-w-48 flex-1"><b>{o.item.quantity} × {o.item.title}</b><p className="text-sm text-muted">#{o.number} · {admin ? `${o.buyer.display_name} from ${o.supplier.display_name}` : side === "buyer" ? o.supplier.display_name : o.buyer.display_name} · {day(o.created_at)}</p></div>
            <div className="text-right"><b>{money(o.total_cents)}</b><p className="text-sm font-semibold text-brand">{o.payment_processing ? "Bank payment clearing" : ORDER_STATUS[o.status]}</p></div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
