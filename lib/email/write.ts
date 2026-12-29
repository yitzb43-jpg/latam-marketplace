// The words and look of every email.
import { SITE_NAME, siteUrl } from "@/lib/config";
import { money, orderName } from "@/lib/format";
import type { T } from "@/lib/i18n/translate";
import type { OrderDetail, QuoteDetail } from "@/lib/queries";

export type About = { order?: OrderDetail; quote?: QuoteDetail; message?: string; company?: string };
type Letter = { subject: string; lines: string[]; quote?: string | null; rows?: [string, string][]; button: [string, string] };

export function write(kind: string, about: About, t: T) {
  const letter = LETTERS[kind]?.(about, t);
  if (!letter) throw new Error(`no email called ${kind}`);
  return render(letter, t);
}

const LETTERS: Record<string, (about: About, t: T) => Letter> = {
  order_confirmed: ({ order }, t) => {
    const o = order!;
    return {
      subject: t("Order #{number} is confirmed", { number: o.number }),
      lines: [
        t("Thanks for your order. {supplier} is getting it ready, and we'll email you when it ships.", { supplier: o.supplier.display_name }),
        t("We hold your payment until the order arrives."),
      ],
      rows: receipt(o, t), button: orderButton(o, t),
    };
  },
  order_new: ({ order }, t) => {
    const o = order!;
    return {
      subject: t("New order #{number}: {name}", { number: o.number, name: orderName(o, t) }),
      lines: [t("{buyer} has paid. Send the goods, then add the tracking details to the order.", { buyer: o.buyer.display_name })],
      rows: [...items(o, t), [t("Shipping"), money(o.shipping_cents)], [t("Marketplace fee"), t.keep(`−${money(o.platform_fee_cents)}`)], [t("You receive"), money(o.total_cents - o.platform_fee_cents)]],
      button: orderButton(o, t),
    };
  },
  order_shipped: ({ order }, t) => {
    const o = order!;
    const rows: [string, string][] = [[t("Carrier"), o.carrier ?? ""], [t("Tracking number"), o.tracking_number ?? ""], [t("Expected arrival"), t.day(o.estimated_arrival)]];
    return {
      subject: t("Order #{number} is on its way", { number: o.number }),
      lines: [t("{supplier} has shipped {name}.", { supplier: o.supplier.display_name, name: orderName(o, t) }), t("When it arrives, check it over and confirm on the order page. If something's wrong, tell us there before you confirm.")],
      rows: rows.filter(([, value]) => value), button: orderButton(o, t),
    };
  },
  payout_waiting: ({ order }, t) => ({
    subject: t("Order #{number} arrived. Tell us where to send your money", { number: order!.number }),
    lines: [t("Your payment for this order is ready. Add your bank details and we'll send it.")],
    button: [t("Set up payouts"), "/supplier/payouts"],
  }),
  payout_sent: ({ order }, t) => {
    const o = order!;
    return {
      subject: t("You've been paid for order #{number}", { number: o.number }),
      lines: [t("The order arrived, and {amount} is on its way to your bank account.", { amount: money(o.total_cents - o.platform_fee_cents) })],
      button: orderButton(o, t),
    };
  },
  order_refunded: ({ order }, t) => {
    const o = order!;
    return {
      subject: t("Your refund for order #{number}", { number: o.number }),
      lines: [t("The full {amount} is on its way back to you. Banks can take a few days to show it.", { amount: money(o.total_cents) })],
      button: orderButton(o, t),
    };
  },
  order_cancelled: ({ order }, t) => ({
    subject: t("Order #{number} was cancelled", { number: order!.number }),
    lines: [t("The buyer got their money back. If you haven't shipped this order, please don't.")],
    button: orderButton(order!, t),
  }),
  order_problem: ({ order }, t) => ({
    subject: t("A problem was reported with order #{number}", { number: order!.number }),
    lines: [t("The payment is on hold until it's settled. You can message the buyer on the order page.")],
    quote: order!.problem_note, button: orderButton(order!, t),
  }),
  admin_problem: ({ order }, t) => ({
    subject: t("Order #{number} needs your decision", { number: order!.number }),
    lines: [t("There's a problem with an order between {buyer} and {supplier}. The payment is on hold until you decide.", { buyer: order!.buyer.display_name, supplier: order!.supplier.display_name })],
    quote: order!.problem_note, button: [t("See the order"), `/admin/orders/${order!.id}`],
  }),
  quote_new: ({ quote }, t) => {
    const q = quote!;
    return {
      subject: t("{buyer} wants a price for {name}", { buyer: q.buyer.display_name, name: `${q.quantity} × ${t.keep(q.variant.product.title)}` }),
      lines: [t("Send your price and shipping cost. The buyer sees the full total and decides.")],
      quote: q.request_note, button: quoteButton(q, t("Send your price")),
    };
  },
  quote_offer: ({ quote }, t) => {
    const q = quote!;
    const goods = (q.unit_price_cents ?? 0) * q.quantity;
    return {
      subject: t("{supplier} sent you a price", { supplier: q.supplier.display_name }),
      lines: [t("This offer is good until {date}.", { date: t.day(q.valid_until) })],
      rows: [[`${q.quantity} × ${money(q.unit_price_cents ?? 0)} ${t.keep(q.variant.product.title)}`, money(goods)], [t("Shipping"), shipping(q.shipping_cents ?? 0, t)], [t("Total"), money(goods + (q.shipping_cents ?? 0))]],
      quote: q.offer_note, button: quoteButton(q, t("See the offer")),
    };
  },
  quote_declined: ({ quote }, t) => ({
    subject: t("{supplier} can't take this request", { supplier: quote!.supplier.display_name }),
    lines: [t("They declined your request for {name}. Other suppliers may be able to help.", { name: `${quote!.quantity} × ${t.keep(quote!.variant.product.title)}` })],
    button: [t("Browse products"), "/products"],
  }),
  message_new: ({ order, quote, message, company }, t) => ({
    subject: order ? t("New message from {name} about order #{number}", { name: company ?? "", number: order.number }) : t("New message from {name} about your quote", { name: company ?? "" }),
    lines: [t("{name} wrote:", { name: company ?? "" })], quote: message,
    button: order ? [t("Read and reply"), `/orders/${order.id}`] : quoteButton(quote!, t("Read and reply")),
  }),
  supplier_verified: ({ company }, t) => ({
    subject: t("{name} is verified", { name: company ?? "" }),
    lines: [t("Your products are now visible to buyers across the US."), t("Add your bank details too, so we can pay you when your first order arrives.")],
    button: [t("Go to your supplier page"), "/supplier"],
  }),
  supplier_rejected: ({ company }, t) => ({
    subject: t("We can't show {name}'s products right now", { name: company ?? "" }),
    lines: [t("We couldn't confirm your business details, so your products aren't visible to buyers. Please check your account.")],
    button: [t("Go to your account"), "/account"],
  }),
  admin_supplier: ({ company }, t) => ({
    subject: t("New supplier to check: {name}", { name: company ?? "" }),
    lines: [t("Their products stay hidden until you approve them.")],
    button: [t("Review the supplier"), "/admin"],
  }),
};

const shipping = (cents: number, t: T) => (cents ? money(cents) : t("Free"));
const items = (o: OrderDetail, t: T) => o.items.map((i): [string, string] => [`${i.quantity} × ${money(i.unit_price_cents)} ${t.keep(i.title)}`, money(i.quantity * i.unit_price_cents)]);
const receipt = (o: OrderDetail, t: T): [string, string][] => [...items(o, t), [t("Shipping"), shipping(o.shipping_cents, t)], [t("Total"), money(o.total_cents)]];
const orderButton = (o: OrderDetail, t: T): [string, string] => [t("See the order"), `/orders/${o.id}`];
const quoteButton = (q: QuoteDetail, label: string): [string, string] => [label, `/quotes/${q.id}`];

const safe = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function render({ subject, lines, quote, rows, button: [label, path] }: Letter, t: T) {
  subject = subject.replace(/\s+/g, " ").trim();
  const url = siteUrl() + path;
  const footer = t("You're getting this because you have an account on {site}.", { site: SITE_NAME });
  const [start, end] = t.dir === "rtl" ? ["right", "left"] : ["left", "right"];
  const cell = "padding:8px 0;border-top:1px solid #dfe5e1;vertical-align:top";
  const html = `<!doctype html><html lang="${t.lang}" dir="${t.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(subject)}</title></head>
<body dir="${t.dir}" style="margin:0;background:#f5f7f6;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#17211d;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<p style="font-size:20px;font-weight:bold;color:#0b5d4e;margin:0 0 16px">${SITE_NAME}</p>
<div style="background:#fff;border:1px solid #dfe5e1;border-radius:14px;padding:24px">
<h1 style="font-size:22px;line-height:1.25;margin:0 0 12px">${safe(subject)}</h1>
${lines.map((l) => `<p style="margin:0 0 12px">${safe(l)}</p>`).join("\n")}
${quote ? `<p style="margin:0 0 12px;padding:12px;background:#f5f7f6;border-radius:8px;white-space:pre-line" dir="auto">${safe(quote)}</p>` : ""}
${rows?.length ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:8px 0 12px;font-size:15px">${rows.map(([a, b]) => `<tr><td style="${cell}">${safe(a)}</td><td style="${cell};text-align:${end};font-weight:bold;padding-${start}:12px">${safe(b)}</td></tr>`).join("")}</table>` : ""}
<p style="margin:20px 0 0"><a href="${safe(url)}" style="display:inline-block;background:#0b5d4e;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">${safe(label)}</a></p>
</div>
<p style="font-size:13px;color:#5b6862;margin:16px 0 0">${safe(footer)}</p>
</div></body></html>`;
  const text = [subject, ...lines, quote, rows?.map(([a, b]) => `${a}: ${b}`).join("\n"), `${label}: ${url}`, footer].filter(Boolean).join("\n\n");
  return { subject, html, text };
}
