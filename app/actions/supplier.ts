"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireSupplier } from "@/lib/auth";
import { CATEGORIES, COUNTRIES, siteUrl } from "@/lib/config";
import { rpc } from "@/lib/db";
import { friendly, type FormState } from "@/lib/errors";
import { toCents, toInt } from "@/lib/format";
import { payments } from "@/lib/payments";
import { handlePaymentEvent } from "@/lib/payments/handle-event";
import { largeFile, PHOTO_BUCKET, smallFile } from "@/lib/photos";
import { isId } from "@/lib/queries";
import { supabaseAdmin } from "@/lib/supabase/admin";

const text = (f: FormData, name: string, max = 200) => String(f.get(name) ?? "").trim().slice(0, max);

export async function saveProduct(_: FormState, form: FormData): Promise<FormState> {
  const { company, user } = await requireSupplier();
  const id = text(form, "id") || null;
  const price = toCents(form.get("unit_price"));
  const shipBase = toCents(form.get("shipping_base") || "0");
  const shipUnit = toCents(form.get("shipping_per_unit") || "0");
  const minQty = toInt(form.get("min_order_qty"), 1, 1_000_000);
  const leadTime = toInt(form.get("lead_time_days"), 0, 365);
  const stock = toInt(form.get("stock") || "0", 0, 100_000_000);
  const freeFrom = form.get("free_shipping_min_qty") ? toInt(form.get("free_shipping_min_qty"), 1, 1_000_000) : undefined;
  const category = text(form, "category");
  const origin = text(form, "origin_country");
  if (!text(form, "title") || !text(form, "unit")) return { error: "Please enter a name and what one unit is (for example, 5 lb bag)." };
  if (!(CATEGORIES as readonly string[]).includes(category)) return { error: "Please choose a category." };
  if (!COUNTRIES[origin]) return { error: "Please choose the country it's made in." };
  if (!price) return { error: "Please enter a price per unit, like 12.50." };
  if (shipBase === null || shipUnit === null || freeFrom === null) return { error: "Please check the shipping prices." };
  if (!minQty || leadTime === null || stock === null) return { error: "Please check the minimum order, days to ship and stock numbers." };

  const tiers: { min_qty: number; unit_price_cents: number }[] = [];
  for (const n of [1, 2, 3]) {
    if (!form.get(`tier_qty_${n}`) && !form.get(`tier_price_${n}`)) continue;
    const min_qty = toInt(form.get(`tier_qty_${n}`), 2, 1_000_000);
    const unit_price_cents = toCents(form.get(`tier_price_${n}`));
    if (!min_qty || !unit_price_cents) return { error: "Each volume price needs a quantity (2 or more) and a price." };
    tiers.push({ min_qty, unit_price_cents });
  }
  tiers.sort((a, b) => a.min_qty - b.min_qty);
  for (let i = 0; i < tiers.length; i++) {
    const before = tiers[i - 1] ?? { min_qty: 1, unit_price_cents: price };
    if (tiers[i].min_qty === before.min_qty || tiers[i].unit_price_cents >= before.unit_price_cents) {
      return { error: "Volume prices should get lower as the quantity goes up." };
    }
  }

  let image_url: string | null = null;
  const photo = text(form, "photo");
  if (photo) {
    // Only a photo this supplier has just uploaded.
    const [folder, name, ...rest] = photo.split("/");
    if (folder !== company.id || !isId(name) || rest.length) return { error: "Please choose the photo again." };
    const bucket = supabaseAdmin().storage.from(PHOTO_BUCKET);
    const found = await Promise.all([largeFile(photo), smallFile(photo)].map((path) => bucket.exists(path)));
    if (!found.every((f) => f.data)) return { error: "Please choose the photo again." };
    image_url = bucket.getPublicUrl(largeFile(photo)).data.publicUrl;
  }

  try {
    await rpc("save_product", {
      p_company_id: company.id, p_product_id: id, p_user_id: user.id,
      p_data: {
        title: text(form, "title"), description: text(form, "description", 5000) || null, category,
        status: form.get("status") === "active" ? "active" : "draft",
        origin_country: origin, ships_from: text(form, "ships_from") || null, lead_time_days: leadTime,
        image_url, sku: text(form, "sku", 60) || "MAIN", unit: text(form, "unit", 60), unit_price_cents: price,
        min_order_qty: minQty, shipping_base_cents: shipBase, shipping_per_unit_cents: shipUnit,
        free_shipping_min_qty: freeFrom ?? null, tiers, stock,
      },
    });
  } catch (err) {
    return { error: friendly(err) };
  }
  redirect("/supplier/products?saved=1");
}

// Gives the browser two one-time addresses to send a photo to. The storage bucket itself refuses
// anything over 4 MB or that isn't a picture.
export async function preparePhotoUpload(): Promise<{ name: string; large: string; small: string } | { error: string }> {
  const { company } = await requireSupplier();
  const name = `${company.id}/${crypto.randomUUID()}`;
  const bucket = supabaseAdmin().storage.from(PHOTO_BUCKET);
  const [large, small] = await Promise.all([bucket.createSignedUploadUrl(largeFile(name)), bucket.createSignedUploadUrl(smallFile(name))]);
  if (large.error || small.error) return { error: friendly(large.error ?? small.error) };
  return { name, large: large.data.signedUrl, small: small.data.signedUrl };
}

export async function changeStock(_: FormState, form: FormData): Promise<FormState> {
  const { company, user } = await requireSupplier();
  const change = toInt(form.get("change"), -10_000_000, 10_000_000);
  if (!change) return { error: "Enter how many to add, or a minus number to take away." };
  const { data: level } = await supabaseAdmin()
    .from("stock_levels")
    .select("variant_id, warehouse_id, warehouse:warehouses!inner(company_id), variant:product_variants!inner(product:products!inner(supplier_id))")
    .eq("variant_id", text(form, "variant")).eq("warehouse_id", text(form, "warehouse"))
    .eq("warehouse.company_id", company.id).eq("variant.product.supplier_id", company.id)
    .maybeSingle();
  if (!level) return { error: "We couldn't find that product." };
  try {
    await rpc("adjust_stock", {
      p_variant_id: level.variant_id, p_warehouse_id: level.warehouse_id, p_change: change,
      p_reason: change > 0 ? "restock" : "count_adjustment", p_user_id: user.id,
    });
  } catch (err) {
    return { error: friendly(err) };
  }
  refresh();
  return { ok: "Stock updated." };
}

export async function setUpPayouts(): Promise<FormState> {
  const { company, role } = await requireSupplier();
  if (role === "member") return { error: "Only the owner or an admin can set up payouts." };
  const db = supabaseAdmin();
  let url: string;
  try {
    const { data, error } = await db.from("companies").select("legal_name, country, payout_account_id").eq("id", company.id).single();
    if (error) throw error;
    const result = await payments().onboardSupplier({
      companyId: company.id, country: data.country, legalName: data.legal_name, existingAccountId: data.payout_account_id,
      returnUrl: `${siteUrl()}/supplier/payouts?done=1`, refreshUrl: `${siteUrl()}/supplier/payouts`,
    });
    if (!data.payout_account_id) {
      const { error: saveError } = await db.from("companies")
        .update({ payout_account_id: result.payoutAccountId }).eq("id", company.id).is("payout_account_id", null);
      if (saveError) throw saveError;
    }
    if (payments().name === "test") {
      await handlePaymentEvent({
        eventId: `test:payout:${company.id}`, type: "payout_account_updated",
        payoutAccountId: result.payoutAccountId, payoutsEnabled: true,
      });
    }
    url = result.setupUrl;
  } catch (err) {
    return { error: friendly(err) };
  }
  redirect(url);
}
