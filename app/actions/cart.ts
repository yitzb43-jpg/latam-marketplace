"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireCompany } from "@/lib/auth";
import { addItems, changeCart, MAX_QUANTITY } from "@/lib/cart";
import type { FormState } from "@/lib/errors";
import { toInt } from "@/lib/format";
import { isId } from "@/lib/queries";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function addToCart(_: FormState, form: FormData): Promise<FormState> {
  const variantId = form.get("variant");
  const quantity = toInt(form.get("quantity"), 1, MAX_QUANTITY);
  if (!isId(variantId) || !quantity) return { error: "Please choose a quantity." };
  const ok = await changeCart((items) => addItems(items, [{ variantId, quantity }]));
  return ok ? { ok: "Added to your cart." } : { error: "Your cart is full. Check out or remove something first." };
}

// 0 removes the line.
export async function setCartQuantity(variantId: string, quantity: number) {
  await changeCart((items) => items.map((i) => (i.variantId === variantId ? { ...i, quantity } : i)));
  refresh();
}

// Puts everything from an earlier order back in the cart, at today's prices.
export async function buyAgain(form: FormData) {
  const orderId = String(form.get("order"));
  const { company } = await requireCompany(`/orders/${orderId}`);
  if (!isId(orderId)) return;
  const { data, error } = await supabaseAdmin().from("orders")
    .select("order_items(variant_id, quantity)").eq("id", orderId).eq("buyer_company_id", company.id).maybeSingle();
  if (error) throw error;
  // One product can be split over two warehouses, so add its rows together first.
  const items = addItems([], (data?.order_items ?? []).map((i) => ({ variantId: i.variant_id, quantity: i.quantity })));
  await changeCart((cart) => [...cart.filter((c) => !items.some((i) => i.variantId === c.variantId)), ...items]);
  redirect("/cart");
}
