// POST /api/checkout
// Body: { buyer_company_id, items: [{ variant_id, quantity }], idempotency_key }
// 1. Holds stock and creates the order in ONE database transaction (place_order).
// 2. Starts the payment for exactly that order total with the payment provider.
// Returns what the checkout page needs to show the payment form.
// Sending the same idempotency_key again returns the same order and payment, never a second one.
import { requireMember, requireUser, errorResponse, fromDbError, HttpError } from "@/lib/auth";
import { rpc } from "@/lib/db";
import { payments } from "@/lib/payments";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await request.json();
    const { buyer_company_id, items, idempotency_key } = body ?? {};
    if (typeof buyer_company_id !== "string" || typeof idempotency_key !== "string") {
      throw new HttpError(422, "buyer_company_id_and_idempotency_key_required");
    }
    await requireMember(user.id, buyer_company_id);

    let orderId: string;
    try {
      orderId = await rpc<string>("place_order", {
        p_buyer_company_id: buyer_company_id,
        p_items: items,
        p_idempotency_key: `${user.id}:${idempotency_key}`,
        p_user_id: user.id,
      });
    } catch (e) {
      throw fromDbError(e as { message: string; details?: string | null });
    }

    const db = supabaseAdmin();
    const { data: order, error: readErr } = await db
      .from("orders")
      .select("id, status, total_cents, currency, hold_expires_at")
      .eq("id", orderId)
      .single();
    if (readErr) throw readErr;
    if (order.status !== "pending_payment") {
      throw new HttpError(409, "order_no_longer_payable", { status: order.status });
    }

    const provider = payments();
    // The provider's own idempotency key: a retry gets the SAME payment back.
    const payment = await provider.createPayment({
      orderId: order.id,
      amountCents: order.total_cents,
      currency: order.currency,
      idempotencyKey: `order-${order.id}-payment`,
    });

    const { error: upErr } = await db
      .from("orders")
      .update({ payment_provider: provider.name, provider_payment_id: payment.providerPaymentId })
      .eq("id", order.id)
      .is("provider_payment_id", null);
    if (upErr) throw upErr;

    return Response.json({
      order_id: order.id,
      total_cents: order.total_cents,
      currency: order.currency,
      hold_expires_at: order.hold_expires_at,
      payment_provider: provider.name,
      client_secret: payment.clientSecret,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
