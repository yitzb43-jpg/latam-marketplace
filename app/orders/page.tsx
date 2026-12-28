import type { Metadata } from "next";
import { OrderList } from "@/components/order-list";
import { Empty } from "@/components/ui";
import { requireCompany } from "@/lib/auth";
import { listOrders } from "@/lib/queries";

export const metadata: Metadata = { title: "My orders" };

export default async function Orders() {
  const { company } = await requireCompany("/orders");
  const orders = await listOrders("buyer", company.id);
  return (
    <div className="page max-w-4xl">
      <h1 className="title">My orders</h1>
      {orders.length ? <OrderList orders={orders} side="buyer" /> : <Empty title="No orders yet" href="/products" action="Browse products">When you buy something, you can follow it here.</Empty>}
    </div>
  );
}
