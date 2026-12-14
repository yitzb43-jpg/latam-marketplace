// POST /api/orders/:id/delivered  (buyer confirms delivery)
// Then pays the supplier their share (order total minus our fee) through the payment provider.
// The payout uses an idempotency key, so running this twice never pays twice.
import { requireMember, requireUser, errorResponse, HttpError } from "@/lib/auth";
import { rpc } from "@/lib/db";
import { payments } from "@/lib/payments";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const user = await requireUser();
    const db = supabaseAdmin();
    const { data: order } = await db
      .from("orders")
      .select("id, buyer_company_id, supplier_company_id, currency, provider_payment_id")
      .eq("id", id)
      .maybeSingle();
    if (!order) throw new HttpError(404, "order_not_found");
    await requireMember(user.id, order.buyer_company_id);

    const status = await rpc<string>("mark_delivered", { p_order_id: id });
    if (status === "completed") return Response.json({ status });
    if (status !== "delivered") throw new HttpError(409, "cannot_mark_delivered", { status });

    return Response.json(await payOutSupplier(order));
  } catch (err) {
    return errorResponse(err);
  }
}

async function payOutSupplier(order: {
  id: string;
  supplier_company_id: string;
  currency: string;
  provider_payment_id: string | null;
}) {
  const { data: supplier } = await supabaseAdmin()
    .from("companies")
    .select("payout_account_id, payouts_enabled")
    .eq("id", order.supplier_company_id)
    .single();
  if (!supplier?.payout_account_id || !supplier.payouts_enabled) {
    // Delivered, but the supplier hasn't finished payout setup. Payout waits; order stays "delivered".
    return { status: "delivered", payout: "waiting_for_supplier_payout_setup" };
  }
  if (!order.provider_payment_id) throw new HttpError(409, "order_has_no_payment");

  const amount = await rpc<number>("supplier_share_cents", { p_order_id: order.id });
  if (!amount || amount <= 0) return { status: "delivered", payout: "nothing_to_pay" };

  const { transferId } = await payments().payOutSupplier({
    orderId: order.id,
    payoutAccountId: supplier.payout_account_id,
    providerPaymentId: order.provider_payment_id,
    amountCents: amount,
    currency: order.currency,
    idempotencyKey: `order-${order.id}-transfer`,
  });

  const status = await rpc<string>("record_transfer", {
    p_order_id: order.id,
    p_transfer_id: transferId,
    p_amount_cents: amount,
  });
  return { status, payout: "sent", amount_cents: amount };
}
