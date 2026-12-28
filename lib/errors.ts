// Database rules raise short codes like 'insufficient_stock'. These are the words people see.
const MESSAGES: Record<string, string> = {
  insufficient_stock: "Sorry, there isn't enough in stock for that quantity anymore. Try a smaller amount.",
  below_minimum_order: "That's below the supplier's minimum order.",
  invalid_items: "This product isn't available right now.",
  cannot_buy_from_own_company: "You can't buy from your own company.",
  price_changed: "The price changed since you opened this page. Please check the new total and try again.",
  quote_not_available: "This offer has expired or was already used.",
  quote_not_found: "We couldn't find that quote.",
  cannot_refund: "This order can't be refunded here because the supplier was already paid.",
  product_not_found: "We couldn't find that product.",
};

export function friendly(err: unknown): string {
  const e = err as { message?: string; code?: string };
  if (e?.message && MESSAGES[e.message]) return MESSAGES[e.message];
  if (e?.code === "23514") return "That change isn't allowed: stock can't go below what buyers have already reserved.";
  console.error(err);
  return "Something went wrong on our side. Please try again.";
}

export type FormState = { error?: string; ok?: string };
