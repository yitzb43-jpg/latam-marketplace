"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { buyAgain } from "./cart";
import { getSession, requireCompany } from "@/lib/auth";
import { changeCart, parseItems } from "@/lib/cart";
import { US_STATES } from "@/lib/config";
import { rpc } from "@/lib/db";
import { emailSoon } from "@/lib/email";
import { getT } from "@/lib/i18n/server";
import { friendly, type FormState } from "@/lib/errors";
import { toInt } from "@/lib/format";
import { payments } from "@/lib/payments";
import { handlePaymentEvent } from "@/lib/payments/handle-event";
import { payOutSupplier, placeOrder, refundOrder, TooManyHolds } from "@/lib/services/orders";
import { supabaseAdmin } from "@/lib/supabase/admin";

const text = (f: FormData, name: string, max = 200) => String(f.get(name) ?? "").trim().slice(0, max);

const CART_KEY = "cart-"; // marks orders that came from the cart

// Loads an order only if the logged-in person's company is on the right side of it.
async function myOrder(orderId: string, side: "buyer" | "supplier" | "either") {
  const { company, user } = await requireCompany(`/orders/${orderId}`);
  const { data: order } = await supabaseAdmin()
    .from("orders")
    .select("id, status, buyer_company_id, supplier_company_id, paid_at, payment_provider, provider_payment_id, total_cents, currency, payment_processing, idempotency_key")
    .eq("id", orderId)
    .maybeSingle();
  const isBuyer = order?.buyer_company_id === company.id;
  const isSupplier = order?.supplier_company_id === company.id && order.paid_at !== null;
  if (!order || (side === "buyer" ? !isBuyer : side === "supplier" ? !isSupplier : !isBuyer && !isSupplier)) {
    throw new Error("order_not_found");
  }
  return { order, company, user };
}

export async function checkout(_: FormState, form: FormData): Promise<FormState> {
  const session = await getSession();
  if (!session) return { error: "Please log in first." };
  if (!session.company || !session.canBuy) return { error: "Your account is set up for selling only, so it can't place orders." };
  const shipTo = {
    business: text(form, "business"), phone: text(form, "phone", 40), street: text(form, "street"),
    city: text(form, "city"), state: text(form, "state").toUpperCase(), zip: text(form, "zip", 10),
  };
  if (!shipTo.business || !shipTo.phone || !shipTo.street || !shipTo.city) return { error: "Please fill in the full delivery address." };
  if (!US_STATES.includes(shipTo.state)) return { error: "Please choose a US state." };
  if (!/^\d{5}(-\d{4})?$/.test(shipTo.zip)) return { error: "Please enter a 5-digit ZIP code." };

  const expectedTotalCents = toInt(form.get("expected_total"), 1, 2_000_000_000);
  const items = parseItems(text(form, "items", 4000)); // one or more products of one supplier
  const quoteId = text(form, "quote");
  const fromCart = form.get("from") === "cart";
  if (!expectedTotalCents || (!quoteId && !items.length)) return { error: "Please go back and choose a quantity." };

  let orderId: string;
  try {
    orderId = await placeOrder({
      userId: session.user.id, companyId: session.company.id,
      ...(quoteId ? { quoteId } : { items }),
      shipTo, expectedTotalCents, key: `${fromCart ? CART_KEY : ""}${text(form, "key", 60)}`,
    });
  } catch (err) {
    if (err instanceof TooManyHolds) return { error: "You have 5 unpaid orders open. Pay or cancel one of them first." };
    return { error: friendly(err) };
  }
  // These items now belong to the order. Cancelling it before paying puts them back.
  if (fromCart) await changeCart((cart) => cart.filter((c) => !items.some((i) => i.variantId === c.variantId)));
  redirect(`/checkout/${orderId}`);
}

// Demo payments only: does what the payment provider's webhook does for real payments.
export async function payInTestMode(form: FormData) {
  if (payments().name !== "test") throw new Error("not_in_test_mode");
  const { order } = await myOrder(text(form, "order"), "buyer");
  if (order.payment_provider === "test" && order.provider_payment_id) {
    await handlePaymentEvent({
      eventId: `test:${order.id}`, type: "payment_succeeded", orderId: order.id,
      providerPaymentId: order.provider_payment_id, amountCents: order.total_cents, currency: order.currency,
    });
  }
  emailSoon();
  redirect(`/orders/${order.id}`);
}

export async function cancelUnpaid(form: FormData) {
  const { order } = await myOrder(text(form, "order"), "buyer");
  if (order.payment_processing) redirect(`/orders/${order.id}`);
  await rpc("release_order_hold", { p_order_id: order.id });
  if (order.idempotency_key.includes(`:${CART_KEY}`)) await buyAgain(form); // back to the cart
  redirect("/orders");
}

export async function shipOrder(_: FormState, form: FormData): Promise<FormState> {
  const { order } = await myOrder(text(form, "order"), "supplier");
  const eta = text(form, "eta", 10);
  const days = (Date.parse(eta) - Date.now()) / 86_400_000;
  if (!text(form, "carrier")) return { error: "Please say who is carrying it." };
  if (!(days > -2 && days < 180)) return { error: "Please choose the date you expect it to arrive." };
  const status = await rpc<string>("mark_shipped", {
    p_order_id: order.id, p_carrier: text(form, "carrier"),
    p_tracking_number: text(form, "tracking") || null, p_estimated_arrival: eta,
  });
  emailSoon();
  refresh();
  return status === "shipped" ? { ok: "Marked as shipped. The buyer can see it now." } : { error: "This order can't be shipped anymore." };
}

export async function confirmDelivery(_: FormState, form: FormData): Promise<FormState> {
  const { order } = await myOrder(text(form, "order"), "buyer");
  // Only something that was sent can arrive.
  if (order.status !== "shipped") return { error: "This order hasn't been shipped yet." };
  const status = await rpc<string>("mark_delivered", { p_order_id: order.id });
  if (status !== "delivered") return { error: "This order can't be confirmed right now." };
  try {
    await payOutSupplier(order.id);
  } catch (err) {
    // The delivery is saved; the hourly job (lib/services/orders.ts) tries the payout again.
    console.error("payout failed, will retry", order.id, err);
  }
  emailSoon();
  refresh();
  return {};
}

export async function reportProblem(_: FormState, form: FormData): Promise<FormState> {
  const { order } = await myOrder(text(form, "order"), "buyer");
  const note = text(form, "note", 2000);
  if (!note) return { error: "Please tell us what's wrong." };
  const status = await rpc<string>("report_problem", { p_order_id: order.id, p_note: note });
  emailSoon();
  refresh();
  return status === "disputed" ? {} : { error: "This order can't be reported anymore." };
}

// Before anything ships, either side can call the order off and the buyer gets everything back.
export async function cancelPaid(_: FormState, form: FormData): Promise<FormState> {
  const { order } = await myOrder(text(form, "order"), "either");
  if (order.status !== "paid") return { error: "This order can't be cancelled anymore." };
  try {
    await refundOrder(order.id, true);
  } catch (err) {
    const e = friendly(err);
    refresh();
    const t = await getT();
    return { error: `${t(e)} ${t("If it was already cancelled, the refund is retried automatically.")}` };
  }
  emailSoon();
  refresh();
  return {};
}

export async function sendMessage(_: FormState, form: FormData): Promise<FormState> {
  const body = text(form, "body", 4000);
  if (!body) return { error: "Please write a message." };
  const orderId = text(form, "order");
  const quoteId = text(form, "quote");
  let ids: { order_id?: string; quote_id?: string };
  let me;
  if (orderId) {
    const mine = await myOrder(orderId, "either");
    if (!mine.order.paid_at) return { error: "You can message the supplier once the order is paid." };
    ids = { order_id: orderId };
    me = mine;
  } else {
    const session = await requireCompany(`/quotes/${quoteId}`);
    const { data: quote } = await supabaseAdmin()
      .from("quotes").select("buyer_company_id, supplier_company_id").eq("id", quoteId).maybeSingle();
    if (!quote || ![quote.buyer_company_id, quote.supplier_company_id].includes(session.company.id)) {
      return { error: "We couldn't find that quote." };
    }
    ids = { quote_id: quoteId };
    me = session;
  }
  const { error } = await supabaseAdmin()
    .from("messages")
    .insert({ ...ids, sender_company_id: me.company.id, sender_user_id: me.user.id, body });
  if (error) return { error: friendly(error) };
  emailSoon();
  refresh();
  return { ok: "Sent." };
}

export async function leaveReview(_: FormState, form: FormData): Promise<FormState> {
  const { order } = await myOrder(text(form, "order"), "buyer");
  const rating = toInt(form.get("rating"), 1, 5);
  if (!rating) return { error: "Please choose a number of stars." };
  if (order.status !== "completed" && order.status !== "delivered") return { error: "You can review an order once it has arrived." };
  const db = supabaseAdmin();
  const { data: bought, error: readError } = await db
    .from("order_items").select("variant:product_variants(product_id)").eq("order_id", order.id);
  if (readError) throw readError;
  // One review per order. With several products, the buyer says which one it's about.
  const products = bought.map((b) => (b.variant as unknown as { product_id: string }).product_id);
  const productId = products.find((p) => p === form.get("product")) ?? (new Set(products).size === 1 ? products[0] : null);
  if (!productId) return { error: "Please choose which product your review is about." };
  const { error } = await db.from("reviews").upsert({
    order_id: order.id, supplier_company_id: order.supplier_company_id, rating, body: text(form, "body", 2000) || null,
    product_id: productId,
  });
  if (error) return { error: friendly(error) };
  refresh();
  return { ok: "Thanks for your review." };
}
