// What can happen to an order, apart from the database rules themselves.
// Callers must check who the user is first; these functions trust their input.
import { rpc } from "@/lib/db";
import { payments } from "@/lib/payments";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type ShipTo = {
  business: string; phone: string; street: string; city: string; state: string; zip: string;
};

// Holds the stock and creates the order in one database transaction.
export async function placeOrder(input: {
  userId: string;
  companyId: string;
  items?: { variantId: string; quantity: number }[];
  quoteId?: string;
  shipTo: ShipTo;
  expectedTotalCents: number;
  key: string;
}) {
  // Nobody can lock up stock by opening checkout after checkout without paying.
  const { count, error } = await supabaseAdmin()
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("buyer_company_id", input.companyId)
    .eq("status", "pending_payment")
    .eq("payment_processing", false);
  if (error) throw error;
  if ((count ?? 0) >= 5) throw new TooManyHolds();

  // Sample listings exist for demos. They can never be bought with real money.
  if (payments().name !== "test" && (await isSampleOrder(input))) throw new Error("invalid_items");

  return rpc<string>("place_order", {
    p_buyer_company_id: input.companyId,
    p_items: input.items?.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })) ?? null,
    p_idempotency_key: `${input.userId}:${input.key}`,
    p_user_id: input.userId,
    p_ship_to: input.shipTo,
    p_quote_id: input.quoteId ?? null,
    p_expected_total_cents: input.expectedTotalCents,
  });
}

async function isSampleOrder({ items, quoteId }: { items?: { variantId: string }[]; quoteId?: string }) {
  const db = supabaseAdmin();
  let ids = items?.map((i) => i.variantId) ?? [];
  if (quoteId) ids = [(await db.from("quotes").select("variant_id").eq("id", quoteId).single()).data?.variant_id];
  const { data, error } = await db
    .from("product_variants")
    .select("product:products!inner(supplier:companies!supplier_id(is_sample))")
    .in("id", ids);
  if (error) throw error;
  const products = data.map((d) => d.product as unknown as { supplier: { is_sample: boolean } });
  return products.length === 0 || products.some((p) => p.supplier.is_sample !== false);
}

export class TooManyHolds extends Error {}

// Starts (or picks up again) the payment for an order.
export async function startPayment(order: { id: string; total_cents: number; currency: string }) {
  const provider = payments();
  const payment = await provider.createPayment({
    orderId: order.id,
    amountCents: order.total_cents,
    currency: order.currency,
    idempotencyKey: `order-${order.id}-payment`,
  });
  const { error } = await supabaseAdmin()
    .from("orders")
    .update({ payment_provider: provider.name, provider_payment_id: payment.providerPaymentId })
    .eq("id", order.id)
    .is("provider_payment_id", null);
  if (error) throw error;
  return payment;
}

// Pays the supplier their share of a delivered order. Safe to run twice: the provider's
// idempotency key and the ledger both stop a second payout.
export async function payOutSupplier(orderId: string): Promise<"sent" | "waiting_for_payout_setup" | "nothing_to_do"> {
  const db = supabaseAdmin();
  const { data: order, error } = await db
    .from("orders")
    .select("id, status, currency, provider_payment_id, supplier:companies!supplier_company_id(payout_account_id, payouts_enabled)")
    .eq("id", orderId)
    .single();
  if (error) throw error;
  if (order.status !== "delivered" || !order.provider_payment_id) return "nothing_to_do";
  const supplier = order.supplier as unknown as { payout_account_id: string | null; payouts_enabled: boolean };
  if (!supplier.payout_account_id || !supplier.payouts_enabled) return "waiting_for_payout_setup";

  const amount = await rpc<number>("supplier_share_cents", { p_order_id: orderId });
  if (!amount || amount <= 0) return "nothing_to_do";
  const { transferId } = await payments().payOutSupplier({
    orderId,
    payoutAccountId: supplier.payout_account_id,
    providerPaymentId: order.provider_payment_id,
    amountCents: amount,
    currency: order.currency,
    idempotencyKey: `order-${orderId}-transfer`,
  });
  await rpc("record_transfer", { p_order_id: orderId, p_transfer_id: transferId, p_amount_cents: amount });
  return "sent";
}

// Full refund. The order is locked first so it can't ship or pay out at the same moment.
// The payment provider's webhook records the money going back.
export async function refundOrder(orderId: string, restock: boolean) {
  await rpc("start_refund", { p_order_id: orderId, p_restock: restock });
  await sendRefund(orderId);
}

// Also used for payments that arrive after the hold ran out.
export async function sendRefund(orderId: string) {
  const { data: order, error } = await supabaseAdmin()
    .from("orders")
    .select("provider_payment_id, total_cents, refund_restock")
    .eq("id", orderId)
    .eq("status", "refund_required")
    .single();
  if (error) throw error;
  if (!order.provider_payment_id) throw new Error("order_has_no_payment");
  const { refundId, completed } = await payments().refund({
    orderId,
    providerPaymentId: order.provider_payment_id,
    restock: order.refund_restock,
    reason: "order_refunded",
    idempotencyKey: `order-${orderId}-refund`,
  });
  if (completed) {
    await rpc("record_refund", {
      p_order_id: orderId, p_refund_id: refundId, p_amount_cents: order.total_cents, p_restock: order.refund_restock,
    });
  }
}

// Runs on a schedule (app/api/cron): confirms old deliveries, then finishes any payout or
// refund that didn't go through the first time.
export async function settleDueOrders() {
  const confirmed = await rpc<number>("auto_confirm_deliveries", {});
  const { data, error } = await supabaseAdmin()
    .from("orders")
    .select("id, status")
    .in("status", ["delivered", "refund_required"])
    .order("updated_at")
    .limit(200);
  if (error) throw error;
  const result = { confirmed, paidOut: 0, refundsSent: 0, waiting: 0, failed: 0 };
  for (const order of data) {
    try {
      if (order.status === "delivered") {
        if ((await payOutSupplier(order.id)) === "sent") result.paidOut++;
        else result.waiting++;
      } else {
        await sendRefund(order.id);
        result.refundsSent++;
      }
    } catch (err) {
      console.error("settling order failed", order.id, err);
      result.failed++;
    }
  }
  return result;
}
