// POST /api/checkout
// Body: { buyer_company_id, items: [{ variant_id, quantity }], idempotency_key }
// 1. Holds stock and creates the order in ONE database transaction (place_order).
// 2. Creates the Stripe payment for exactly that order total.
// Returns the client_secret the checkout page uses to collect the payment.
// Sending the same idempotency_key again returns the same order and payment, never a second one.
import { requireMember, requireUser, errorResponse, fromDbError, HttpError } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { stripe } from "@/lib/stripe";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await request.json();
    const { buyer_company_id, items, idempotency_key } = body ?? {};
    if (typeof buyer_company_id !== "string" || typeof idempotency_key !== "string") {
      throw new HttpError(422, "buyer_company_id_and_idempotency_key_required");
    }
    await requireMember(user.id, buyer_company_id);

    const db = supabaseAdmin();
    const { data: orderId, error } = await db.rpc("place_order", {
      p_buyer_company_id: buyer_company_id,
      p_items: items,
      p_idempotency_key: `${user.id}:${idempotency_key}`,
      p_user_id: user.id,
    });
    if (error) throw fromDbError(error);

    const { data: order, error: readErr } = await db
      .from("orders")
      .select("id, status, total_cents, currency, stripe_payment_intent_id, hold_expires_at")
      .eq("id", orderId)
      .single();
    if (readErr) throw readErr;
    if (order.status !== "pending_payment") {
      throw new HttpError(409, "order_no_longer_payable", { status: order.status });
    }

    // Stripe's own idempotency key: a retry gets the SAME payment back.
    const intent = await stripe().paymentIntents.create(
      {
        amount: order.total_cents,
        currency: order.currency,
        automatic_payment_methods: { enabled: true },
        transfer_group: order.id, // links the later supplier transfer to this payment
        metadata: { order_id: order.id },
      },
      { idempotencyKey: `order-${order.id}-payment` },
    );

    if (!order.stripe_payment_intent_id) {
      const { error: upErr } = await db
        .from("orders")
        .update({ stripe_payment_intent_id: intent.id })
        .eq("id", order.id)
        .is("stripe_payment_intent_id", null);
      if (upErr) throw upErr;
    }

    return Response.json({
      order_id: order.id,
      total_cents: order.total_cents,
      hold_expires_at: order.hold_expires_at,
      client_secret: intent.client_secret,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
