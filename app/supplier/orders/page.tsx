import { OrderList } from "@/components/order-list";
import { Empty } from "@/components/ui";
import { requireSupplier } from "@/lib/auth";
import { listOrders } from "@/lib/queries";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Orders to fulfil");

export default async function SupplierOrders() {
  const t = await getT();
  const { company } = await requireSupplier();
  const orders = await listOrders("supplier", company.id);
  return <><h1 className="title">{t("Orders")}</h1>{orders.length ? <OrderList orders={orders} side="supplier" /> : <Empty title={t("No orders yet")}>{t("Paid orders from buyers show up here.")}</Empty>}</>;
}
