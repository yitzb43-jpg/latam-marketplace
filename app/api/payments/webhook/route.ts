// POST /api/payments/webhook
// The payment provider (Stripe today) calls this when something happens to a payment.
// Each event is recorded in payment_events so a repeated delivery is ignored, and every
// handler is safe to run twice anyway.
import { emailSoon } from "@/lib/email";
import { payments } from "@/lib/payments";
import { handlePaymentEvent } from "@/lib/payments/handle-event";
import type { PaymentEvent } from "@/lib/payments/types";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  let event: PaymentEvent;
  try {
    event = await payments().parseWebhook(request);
  } catch {
    return new Response("bad signature", { status: 400 });
  }

  const db = supabaseAdmin();
  const { data: seen } = await db.from("payment_events").select("processed_at").eq("id", event.eventId).maybeSingle();
  if (seen?.processed_at) return Response.json({ received: true, duplicate: true });
  if (!seen) {
    await db
      .from("payment_events")
      .upsert({ id: event.eventId, type: event.type }, { onConflict: "id", ignoreDuplicates: true });
  }

  try {
    await handlePaymentEvent(event);
    emailSoon();
  } catch (err) {
    console.error("payment event handling failed", event.eventId, err);
    // A non-2xx answer makes the provider retry later. Handlers are idempotent, so that's safe.
    return new Response("handler error", { status: 500 });
  }

  await db.from("payment_events").update({ processed_at: new Date().toISOString() }).eq("id", event.eventId);
  return Response.json({ received: true });
}
