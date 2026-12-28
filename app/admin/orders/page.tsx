import type { Metadata } from "next";
import { OrderList } from "@/components/order-list";
import { Empty } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { loadOrders } from "@/lib/queries";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "All orders" };

export default async function AdminOrders() {
  await requireAdmin();
  const { data, error } = await supabaseAdmin().from("orders").select("id").order("number", { ascending: false }).limit(100);
  if (error) throw error;
  const orders = await loadOrders(data.map((o) => o.id));
  return <><h1 className="title">Latest 100 orders</h1>{orders.length ? <OrderList orders={orders} side="buyer" admin /> : <Empty title="No orders yet" />}</>;
}
