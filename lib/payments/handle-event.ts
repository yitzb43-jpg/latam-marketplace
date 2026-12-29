// What the app does when the payment provider reports something. Provider-neutral:
// it only sees PaymentEvent, never Stripe objects. Every branch is safe to run twice.
import { rpc } from "@/lib/db";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendRefund } from "@/lib/services/orders";
import type { PaymentEvent } from "./types";

export async function handlePaymentEvent(event: PaymentEvent) {
  const db = supabaseAdmin();

  switch (event.type) {
    case "payment_succeeded": {
      // The ONLY place an order becomes paid.
      const status = await rpc<string>("confirm_payment", {
        p_order_id: event.orderId,
        p_provider_payment_id: event.providerPaymentId,
        p_amount_cents: event.amountCents,
        p_currency: event.currency,
      });
      if (status === "refund_required") {
        // Paid after the stock hold expired: give the money back automatically.
        await sendRefund(event.orderId);
      }
      return;
    }

    case "payment_processing": {
      await rpc("mark_payment_processing", { p_order_id: event.orderId });
      return;
    }

    case "payment_failed": {
      // A declined card can be tried again until the hold runs out. A bank transfer that
      // bounced, or a cancelled payment, puts the stock back on sale.
      await rpc("handle_failed_payment", { p_order_id: event.orderId, p_final: event.final });
      return;
    }

    case "refund_succeeded": {
      const { data: order } = await db
        .from("orders")
        .select("id")
        .eq("provider_payment_id", event.providerPaymentId)
        .maybeSingle();
      if (!order) return;
      await rpc("record_refund", {
        p_order_id: order.id,
        p_refund_id: event.refundId,
        p_amount_cents: event.amountCents,
        p_restock: event.restock,
      });
      return;
    }

    case "dispute_opened": {
      // Freezes the order: no supplier payout happens while it's disputed.
      const { error } = await db
        .from("orders")
        .update({ status: "disputed" })
        .eq("provider_payment_id", event.providerPaymentId);
      if (error) throw error;
      return;
    }

    case "payout_account_updated": {
      const { error } = await db
        .from("companies")
        .update({ payouts_enabled: event.payoutsEnabled })
        .eq("payout_account_id", event.payoutAccountId);
      if (error) throw error;
      return;
    }

    case "ignored":
      return;
  }
}
