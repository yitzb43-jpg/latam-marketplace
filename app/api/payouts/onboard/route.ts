// POST /api/payouts/onboard  Body: { company_id }
// Creates the supplier's payout account with the payment provider (first time only) and
// returns the provider's setup page, where they enter business and bank details.
import { requireMember, requireUser, errorResponse, HttpError } from "@/lib/auth";
import { payments } from "@/lib/payments";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const { company_id } = (await request.json()) ?? {};
    if (typeof company_id !== "string") throw new HttpError(422, "company_id_required");
    const role = await requireMember(user.id, company_id);
    if (role === "member") throw new HttpError(403, "owner_or_admin_required");

    const db = supabaseAdmin();
    const { data: company } = await db
      .from("companies")
      .select("id, kind, country, legal_name, payout_account_id")
      .eq("id", company_id)
      .single();
    if (!company || company.kind === "buyer") throw new HttpError(422, "only_suppliers_receive_payouts");

    const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    const { payoutAccountId, setupUrl } = await payments().onboardSupplier({
      companyId: company.id,
      country: company.country,
      legalName: company.legal_name,
      existingAccountId: company.payout_account_id,
      returnUrl: `${site}/supplier/payouts?done=1`,
      refreshUrl: `${site}/supplier/payouts?refresh=1`,
    });

    if (!company.payout_account_id) {
      const { error } = await db
        .from("companies")
        .update({ payout_account_id: payoutAccountId })
        .eq("id", company.id)
        .is("payout_account_id", null);
      if (error) throw error;
    }
    return Response.json({ url: setupUrl });
  } catch (err) {
    return errorResponse(err);
  }
}
