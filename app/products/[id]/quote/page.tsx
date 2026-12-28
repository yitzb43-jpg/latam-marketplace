import type { Metadata } from "next";
import { requestQuote } from "@/app/actions/quotes";
import { ActionForm } from "@/components/action-form";
import { requireCompany } from "@/lib/auth";
import { getProduct } from "@/lib/queries";

export const metadata: Metadata = { title: "Ask for a quote" };

export default async function AskQuote({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ qty?: string }> }) {
  const { id } = await params;
  const { product, variant } = await getProduct(id);
  await requireCompany(`/products/${id}/quote`);
  const qty = Number((await searchParams).qty) || variant.min_order_qty;
  return (
    <div className="page max-w-2xl">
      <h1 className="title">Ask {product.supplier.display_name} for a quote</h1>
      <p className="text-muted">{product.title}, sold per {variant.title}. The supplier answers with a price and shipping cost. You decide whether to accept.</p>
      <ActionForm action={requestQuote} submit="Send request" className="card">
        <input type="hidden" name="product" value={id} />
        <label className="label">How many do you need?<input name="quantity" inputMode="numeric" defaultValue={qty} required className="field" /></label>
        <label className="label">ZIP code to ship to<input name="zip" inputMode="numeric" autoComplete="postal-code" required className="field" /></label>
        <label className="label">Anything special? (optional)<textarea name="note" rows={4} maxLength={2000} placeholder="Custom packaging, delivery date, a different size" className="field" /></label>
      </ActionForm>
    </div>
  );
}
