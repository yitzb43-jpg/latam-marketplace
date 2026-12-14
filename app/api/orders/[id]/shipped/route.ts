// POST /api/orders/:id/shipped  (supplier marks the order as shipped)
import { requireMember, requireUser, errorResponse, HttpError } from "@/lib/auth";
import { rpc } from "@/lib/db";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const user = await requireUser();
    const { data: order } = await supabaseAdmin()
      .from("orders")
      .select("supplier_company_id")
      .eq("id", id)
      .maybeSingle();
    if (!order) throw new HttpError(404, "order_not_found");
    await requireMember(user.id, order.supplier_company_id);

    const status = await rpc<string>("mark_shipped", { p_order_id: id });
    if (status !== "shipped") throw new HttpError(409, "cannot_mark_shipped", { status });
    return Response.json({ status });
  } catch (err) {
    return errorResponse(err);
  }
}
