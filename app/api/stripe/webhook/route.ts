// POST /api/stripe/webhook
// Stripe calls this when something happens to a payment. This is the ONLY place an order
// becomes "paid": never trust the browser's "payment succeeded" page.
// Every event is recorded in stripe_events, and every handler is safe to run twice,
// because Stripe can deliver the same event more than once.
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !secret) return new Response("missing signature", { status: 400 });

  let event: Stripe.Event;
  try {
    // Must use the raw text body: any re-formatting breaks the signature check.
    event = stripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return new Response("bad signature", { status: 400 });
  }

  const db = supabaseAdmin();
  const { data: seen } = await db
    .from("stripe_events")
    .select("processed_at")
    .eq("id", event.id)
    .maybeSingle();
  if (seen?.processed_at) return Response.json({ received: true, duplicate: true });
  if (!seen) {
    await db.from("stripe_events").upsert({ id: event.id, type: event.type }, { onConflict: "id", ignoreDuplicates: true });
  }

  try {
    await handle(event);
  } catch (err) {
    console.error("webhook handling failed", event.id, err);
    // A non-2xx answer makes Stripe retry later. Handlers are idempotent, so that's safe.
    return new Response("handler error", { status: 500 });
  }

  await db.from("stripe_events").update({ processed_at: new Date().toISOString() }).eq("id", event.id);
  return Response.json({ received: true });
}

async function orderIdForPaymentIntent(paymentIntentId: string): Promise<string | null> {
  const { data } = await supabaseAdmin()
    .from("orders")
    .select("id")
    .eq("stripe_payment_intent_id", paymentIntentId)
    .maybeSingle();
  return data?.id ?? null;
}

async function handle(event: Stripe.Event) {
  const db = supabaseAdmin();

  switch (event.type) {
    case "payment_intent.succeeded": {
      const pi = event.data.object;
      const orderId = pi.metadata.order_id;
      if (!orderId) return;
      const { data: status, error } = await db.rpc("confirm_payment", {
        p_order_id: orderId,
        p_payment_intent_id: pi.id,
        p_amount_cents: pi.amount_received,
        p_currency: pi.currency,
      });
      if (error) throw error;
      if (status === "refund_required") {
        // Paid after the stock hold expired: give the money back automatically.
        await stripe().refunds.create(
          { payment_intent: pi.id, metadata: { order_id: orderId, reason: "hold_expired" } },
          { idempotencyKey: `late-payment-refund-${pi.id}` },
        );
      }
      return;
    }

    case "payment_intent.payment_failed":
    case "payment_intent.canceled": {
      const orderId = event.data.object.metadata.order_id;
      if (!orderId) return;
      const { error } = await db.rpc("release_order_hold", { p_order_id: orderId });
      if (error) throw error;
      return;
    }

    case "refund.created":
    case "refund.updated": {
      const refund = event.data.object;
      if (refund.status !== "succeeded" || !refund.payment_intent) return;
      const piId = typeof refund.payment_intent === "string" ? refund.payment_intent : refund.payment_intent.id;
      const orderId = await orderIdForPaymentIntent(piId);
      if (!orderId) return;
      const { error } = await db.rpc("record_refund", {
        p_order_id: orderId,
        p_refund_id: refund.id,
        p_amount_cents: refund.amount,
        p_restock: refund.metadata?.restock === "true",
      });
      if (error) throw error;
      return;
    }

    case "charge.dispute.created": {
      const dispute = event.data.object;
      const piId = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id;
      if (!piId) return;
      // Freezes the order: no supplier payout happens while it's disputed.
      const { error } = await db.from("orders").update({ status: "disputed" }).eq("stripe_payment_intent_id", piId);
      if (error) throw error;
      return;
    }

    case "account.updated": {
      const account = event.data.object;
      const { error } = await db
        .from("companies")
        .update({ payouts_enabled: account.payouts_enabled ?? false })
        .eq("stripe_account_id", account.id);
      if (error) throw error;
      return;
    }

    default:
      return; // Not an event we act on.
  }
}
