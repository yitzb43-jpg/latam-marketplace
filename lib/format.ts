import type { T } from "./i18n/translate";

export function money(cents: number) {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

// "$12.50" typed by a person to 1250. Returns null when it isn't a sensible amount.
export function toCents(input: FormDataEntryValue | null): number | null {
  const text = String(input ?? "").replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return cents <= 100_000_000 ? cents : null;
}

export function fromCents(cents: number | null | undefined) {
  return cents == null ? "" : (cents / 100).toFixed(2);
}

export function toInt(input: FormDataEntryValue | null, min: number, max: number): number | null {
  const text = String(input ?? "").trim();
  if (!/^-?\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= min && n <= max ? n : null;
}

export const ORDER_STATUS: Record<string, string> = {
  pending_payment: "Waiting for payment",
  paid: "Paid, preparing",
  shipped: "On its way",
  delivered: "Delivered",
  completed: "Complete",
  cancelled: "Cancelled",
  refund_required: "Refund in progress",
  refunded: "Refunded",
  disputed: "Problem being reviewed",
};

export const QUOTE_STATUS: Record<string, string> = {
  open: "Waiting for supplier",
  quoted: "Offer ready",
  accepted: "Accepted",
  declined: "Declined",
  cancelled: "Cancelled",
};

type Named = { items: { quantity: number; title: string }[] };
export function orderName({ items }: Named, t: T) {
  return items.length === 1 ? `${items[0].quantity} × ${t.keep(items[0].title)}`
    : t("{name} and {n} more", { name: items[0].title, n: items.length - 1 });
}
