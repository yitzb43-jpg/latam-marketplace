import { requestQuote } from "@/app/actions/quotes";
import { ActionForm } from "@/components/action-form";
import { requireCompany } from "@/lib/auth";
import { getProduct } from "@/lib/queries";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Ask for a quote");

export default async function AskQuote({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ qty?: string }> }) {
  const t = await getT();
  const { id } = await params;
  const { product, variant } = await getProduct(id);
  await requireCompany(`/products/${id}/quote`);
  const qty = Number((await searchParams).qty) || variant.min_order_qty;
  return (
    <div className="page max-w-2xl">
      <h1 className="title">{t("Ask {supplier} for a quote", { supplier: product.supplier.display_name })}</h1>
      <p className="text-muted">{t("{title}, sold per {unit}. The supplier answers with a price and shipping cost. You decide whether to accept.", { title: product.title, unit: variant.title })}</p>
      <ActionForm action={requestQuote} submit={t("Send request")} className="card">
        <input type="hidden" name="product" value={id} />
        <label className="label">{t("How many do you need?")}<input name="quantity" inputMode="numeric" defaultValue={qty} required className="field" /></label>
        <label className="label">{t("ZIP code to ship to")}<input name="zip" inputMode="numeric" autoComplete="postal-code" required className="field" /></label>
        <label className="label">{t("Anything special? (optional)")}<textarea name="note" rows={4} maxLength={2000} placeholder={t("Custom packaging, delivery date, a different size")} className="field" /></label>
      </ActionForm>
    </div>
  );
}
