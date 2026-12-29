import { OrderList } from "@/components/order-list";
import { Empty } from "@/components/ui";
import { requireCompany } from "@/lib/auth";
import { listOrders } from "@/lib/queries";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("My orders");

export default async function Orders() {
  const t = await getT();
  const { company } = await requireCompany("/orders");
  const orders = await listOrders("buyer", company.id);
  return (
    <div className="page max-w-4xl">
      <h1 className="title">{t("My orders")}</h1>
      {orders.length ? <OrderList orders={orders} side="buyer" /> : <Empty title={t("No orders yet")} href="/products" action={t("Browse products")}>{t("When you buy something, you can follow it here.")}</Empty>}
    </div>
  );
}
