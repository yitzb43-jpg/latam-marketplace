// POST /api/orders/:id/delivered  (buyer confirms delivery)
// Then pays the supplier their share (order total minus our fee) through Stripe Connect.
// The transfer uses an idempotency key, so running this twice never pays twice.
import { requireMember, requireUser, errorResponse, HttpError } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { stripe } from "@/lib/stripe";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const user = await requireUser();
    const db = supabaseAdmin();
    const { data: order } = await db
      .from("orders")
      .select("id, buyer_company_id, supplier_company_id, currency, stripe_payment_intent_id")
      .eq("id", id)
      .maybeSingle();
    if (!order) throw new HttpError(404, "order_not_found");
    await requireMember(user.id, order.buyer_company_id);

    const { data: status, error } = await db.rpc("mark_delivered", { p_order_id: id });
    if (error) throw error;
    if (status === "completed") return Response.json({ status });
    if (status !== "delivered") throw new HttpError(409, "cannot_mark_delivered", { status });

    const result = await payOutSupplier(order);
    return Response.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}

async function payOutSupplier(order: {
  id: string;
  supplier_company_id: string;
  currency: string;
  stripe_payment_intent_id: string | null;
}) {
  const db = supabaseAdmin();
  const { data: supplier } = await db
    .from("companies")
    .select("stripe_account_id, payouts_enabled")
    .eq("id", order.supplier_company_id)
    .single();
  if (!supplier?.stripe_account_id || !supplier.payouts_enabled) {
    // Delivered, but the supplier hasn't finished Stripe setup. Payout waits; order stays "delivered".
    return { status: "delivered", payout: "waiting_for_supplier_stripe_setup" };
  }

  const { data: amount, error } = await db.rpc("supplier_share_cents", { p_order_id: order.id });
  if (error) throw error;
  if (!amount || amount <= 0) return { status: "delivered", payout: "nothing_to_pay" };

  // Tie the transfer to the buyer's charge so it only uses that money.
  const pi = await stripe().paymentIntents.retrieve(order.stripe_payment_intent_id!);
  const chargeId = typeof pi.latest_charge === "string" ? pi.latest_charge : pi.latest_charge?.id;

  const transfer = await stripe().transfers.create(
    {
      amount,
      currency: order.currency,
      destination: supplier.stripe_account_id,
      transfer_group: order.id,
      ...(chargeId ? { source_transaction: chargeId } : {}),
      metadata: { order_id: order.id },
    },
    { idempotencyKey: `order-${order.id}-transfer` },
  );

  const { data: status, error: recErr } = await db.rpc("record_transfer", {
    p_order_id: order.id,
    p_transfer_id: transfer.id,
    p_amount_cents: amount,
  });
  if (recErr) throw recErr;
  return { status, payout: "sent", amount_cents: amount };
}
