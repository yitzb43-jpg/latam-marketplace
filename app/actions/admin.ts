"use server";
import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { rpc } from "@/lib/db";
import { emailSoon } from "@/lib/email";
import { getT } from "@/lib/i18n/server";
import { friendly, type FormState } from "@/lib/errors";
import { toInt } from "@/lib/format";
import { payOutSupplier, refundOrder, settleDueOrders } from "@/lib/services/orders";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function setVerification(form: FormData) {
  await requireAdmin();
  const verification = String(form.get("to"));
  if (!["pending", "verified", "rejected"].includes(verification)) return;
  const { error } = await supabaseAdmin().from("companies").update({ verification }).eq("id", String(form.get("company")));
  if (error) throw error;
  emailSoon();
  refresh();
}

export async function decideProblem(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const orderId = String(form.get("order"));
  try {
    if (form.get("decision") === "refund") {
      await refundOrder(orderId, form.get("restock") === "on");
    } else if (form.get("decision") === "release") {
      await rpc("resolve_problem_for_supplier", { p_order_id: orderId });
      await payOutSupplier(orderId);
    }
  } catch (err) {
    refresh();
    return { error: friendly(err) };
  }
  emailSoon();
  refresh();
  return {};
}

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const percent = Number(form.get("fee"));
  const hold = toInt(form.get("hold"), 5, 120);
  const confirm = toInt(form.get("confirm"), 1, 60);
  if (form.get("fee") === "" || !(percent >= 0 && percent <= 50)) return { error: "The fee must be between 0% and 50%." };
  if (!hold || !confirm) return { error: "Hold time must be 5 to 120 minutes, and auto-confirm 1 to 60 days." };
  const { error } = await supabaseAdmin().from("platform_settings")
    .update({ platform_fee_bps: Math.round(percent * 100), hold_minutes: hold, auto_confirm_days: confirm }).eq("id", true);
  if (error) return { error: friendly(error) };
  refresh();
  return { ok: "Saved. New orders use these settings." };
}

export async function settleNow(): Promise<FormState> {
  await requireAdmin();
  try {
    const r = await settleDueOrders();
    emailSoon();
    refresh();
    return { ok: (await getT())("Done: {confirmed} deliveries confirmed, {paidOut} suppliers paid, {refundsSent} refunds sent, {waiting} waiting for payout setup, {failed} failed.", r) };
  } catch (err) {
    return { error: friendly(err) };
  }
}
