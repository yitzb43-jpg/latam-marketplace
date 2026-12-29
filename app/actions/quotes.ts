"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireCompany, requireSupplier } from "@/lib/auth";
import { emailSoon } from "@/lib/email";
import { friendly, type FormState } from "@/lib/errors";
import { toCents, toInt } from "@/lib/format";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseForUser } from "@/lib/supabase/server";

const text = (f: FormData, name: string, max = 200) => String(f.get(name) ?? "").trim().slice(0, max);

export async function requestQuote(_: FormState, form: FormData): Promise<FormState> {
  const productId = text(form, "product");
  const session = await requireCompany(`/products/${productId}/quote`);
  if (!session.canBuy) return { error: "Your account is set up for selling only, so it can't ask for quotes." };
  const quantity = toInt(form.get("quantity"), 1, 1_000_000);
  if (!quantity) return { error: "Please enter how many you need." };
  const zip = text(form, "zip", 10);
  if (!/^\d{5}(-\d{4})?$/.test(zip)) return { error: "Please enter the 5-digit ZIP code to ship to." };
  // Read as the visitor, so only live products can be quoted.
  const { data: product } = await (await supabaseForUser())
    .from("products").select("supplier_id, product_variants(id, created_at)").eq("id", productId).eq("status", "active").maybeSingle();
  const variant = product?.product_variants[0];
  if (!product || !variant) return { error: "This product isn't available right now." };
  if (product.supplier_id === session.company.id) return { error: "This is your own product." };
  const { data, error } = await supabaseAdmin()
    .from("quotes")
    .insert({
      buyer_company_id: session.company.id, supplier_company_id: product.supplier_id, variant_id: variant.id,
      quantity, ship_to_zip: zip, request_note: text(form, "note", 2000) || null, created_by: session.user.id,
    })
    .select("id").single();
  if (error) return { error: friendly(error) };
  emailSoon();
  redirect(`/quotes/${data.id}`);
}

export async function sendOffer(_: FormState, form: FormData): Promise<FormState> {
  const { company } = await requireSupplier();
  const unit = toCents(form.get("unit_price"));
  const shipping = toCents(form.get("shipping"));
  const days = toInt(form.get("valid_days"), 1, 90);
  if (!unit) return { error: "Please enter a price per unit, like 12.50." };
  if (shipping === null) return { error: "Please enter the shipping cost. Use 0 if it's included." };
  if (!days) return { error: "Please choose how long the offer is good for (1 to 90 days)." };
  const { data, error } = await supabaseAdmin()
    .from("quotes")
    .update({
      status: "quoted", unit_price_cents: unit, shipping_cents: shipping, offer_note: text(form, "note", 2000) || null,
      valid_until: new Date(Date.now() + days * 86_400_000).toISOString(), updated_at: new Date().toISOString(),
    })
    .eq("id", text(form, "quote")).eq("supplier_company_id", company.id).in("status", ["open", "quoted"])
    .select("id");
  if (error) return { error: friendly(error) };
  if (!data.length) return { error: "This quote can't be changed anymore." };
  emailSoon();
  refresh();
  return { ok: "Offer sent. The buyer can accept it now." };
}

// The supplier declines, or the buyer cancels.
export async function closeQuote(form: FormData) {
  const { company } = await requireCompany("/quotes");
  const id = text(form, "quote");
  const db = supabaseAdmin();
  for (const [side, status] of [["supplier_company_id", "declined"], ["buyer_company_id", "cancelled"]] as const) {
    const { error } = await db.from("quotes")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id).eq(side, company.id).in("status", ["open", "quoted"]);
    if (error) throw error;
  }
  emailSoon();
  refresh();
}
