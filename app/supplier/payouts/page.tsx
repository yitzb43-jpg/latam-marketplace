import { setUpPayouts } from "@/app/actions/supplier";
import { ActionForm } from "@/components/action-form";
import { OrderList } from "@/components/order-list";
import { requireSupplier } from "@/lib/auth";
import { listOrders } from "@/lib/queries";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Payouts");

export default async function Payouts({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const t = await getT();
  const { company } = await requireSupplier();
  const paid = (await listOrders("supplier", company.id)).filter((o) => o.status === "completed");
  const waiting = (await searchParams).done && !company.payouts_enabled;
  return (
    <>
      <h1 className="title">{t("Payouts")}</h1>
      {company.payouts_enabled ? <p className="card"><b>{t("You're all set.")}</b>{" "}{t("When a buyer confirms an order arrived, your share is sent to your bank.")}</p> : (
        <ActionForm action={async () => { "use server"; return setUpPayouts(); }} submit={waiting ? t("Continue setup") : t("Set up payouts")} className="card max-w-xl">
          <h2 className="text-xl">{t("Where should we send your money?")}</h2>
          <p className="text-muted">{waiting ? t("Your details are being checked. This page updates when it's done. If something was missing, you can continue below.") : t("You'll enter your business and bank details on our payment partner's secure page. We never see your bank details.")}</p>
        </ActionForm>
      )}
      {paid.length > 0 && <section className="flex flex-col gap-3"><h2 className="text-xl">{t("Paid orders")}</h2><OrderList orders={paid} side="supplier" /></section>}
    </>
  );
}
