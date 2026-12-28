import type { Metadata } from "next";
import { setUpPayouts } from "@/app/actions/supplier";
import { ActionForm } from "@/components/action-form";
import { OrderList } from "@/components/order-list";
import { requireSupplier } from "@/lib/auth";
import { listOrders } from "@/lib/queries";

export const metadata: Metadata = { title: "Payouts" };

export default async function Payouts({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const { company } = await requireSupplier();
  const paid = (await listOrders("supplier", company.id)).filter((o) => o.status === "completed");
  const waiting = (await searchParams).done && !company.payouts_enabled;
  return (
    <>
      <h1 className="title">Payouts</h1>
      {company.payouts_enabled ? <p className="card"><b>You&apos;re all set.</b> When a buyer confirms an order arrived, your share is sent to your bank.</p> : (
        <ActionForm action={async () => { "use server"; return setUpPayouts(); }} submit={waiting ? "Continue setup" : "Set up payouts"} className="card max-w-xl">
          <h2 className="text-xl">Where should we send your money?</h2>
          <p className="text-muted">{waiting ? "Your details are being checked. This page updates when it's done. If something was missing, you can continue below." : "You'll enter your business and bank details on our payment partner's secure page. We never see your bank details."}</p>
        </ActionForm>
      )}
      {paid.length > 0 && <section className="flex flex-col gap-3"><h2 className="text-xl">Paid orders</h2><OrderList orders={paid} side="supplier" /></section>}
    </>
  );
}
