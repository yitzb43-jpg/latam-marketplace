import type { Metadata } from "next";
import { OrderList } from "@/components/order-list";
import { Empty } from "@/components/ui";
import { requireSupplier } from "@/lib/auth";
import { listOrders } from "@/lib/queries";

export const metadata: Metadata = { title: "Orders to fulfil" };

export default async function SupplierOrders() {
  const { company } = await requireSupplier();
  const orders = await listOrders("supplier", company.id);
  return <><h1 className="title">Orders</h1>{orders.length ? <OrderList orders={orders} side="supplier" /> : <Empty title="No orders yet">Paid orders from buyers show up here.</Empty>}</>;
}
