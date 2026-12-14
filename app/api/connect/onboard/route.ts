// POST /api/connect/onboard  Body: { company_id }
// Creates the supplier's Stripe account (first time only) and returns a Stripe-hosted
// link where they enter their business and bank details. Stripe does the identity checks.
import { requireMember, requireUser, errorResponse, HttpError } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { stripe } from "@/lib/stripe";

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
      .select("id, kind, country, legal_name, stripe_account_id")
      .eq("id", company_id)
      .single();
    if (!company || company.kind === "buyer") throw new HttpError(422, "only_suppliers_receive_payouts");

    let accountId = company.stripe_account_id as string | null;
    if (!accountId) {
      const account = await stripe().accounts.create(
        {
          type: "express",
          country: company.country,
          business_type: "company",
          company: { name: company.legal_name },
          capabilities: { transfers: { requested: true } },
          metadata: { company_id: company.id },
        },
        { idempotencyKey: `connect-account-${company.id}` },
      );
      accountId = account.id;
      const { error } = await db
        .from("companies")
        .update({ stripe_account_id: accountId })
        .eq("id", company.id)
        .is("stripe_account_id", null);
      if (error) throw error;
    }

    const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    const link = await stripe().accountLinks.create({
      account: accountId,
      type: "account_onboarding",
      refresh_url: `${site}/supplier/payouts?refresh=1`,
      return_url: `${site}/supplier/payouts?done=1`,
    });
    return Response.json({ url: link.url });
  } catch (err) {
    return errorResponse(err);
  }
}
