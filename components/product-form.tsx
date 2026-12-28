import { saveProduct } from "@/app/actions/supplier";
import { CATEGORIES, COUNTRIES } from "@/lib/config";
import { fromCents } from "@/lib/format";
import type { ListedProduct, Variant } from "@/lib/queries";
import { ActionForm } from "./action-form";

export function ProductForm({ product: p, variant: v, country }: { product?: ListedProduct; variant?: Variant; country: string }) {
  const tiers = [...(v?.price_tiers ?? [])].sort((a, b) => a.min_qty - b.min_qty);
  return (
    <ActionForm action={saveProduct} submit="Save product">
      {p && <input type="hidden" name="id" value={p.id} />}
      <section className="card flex flex-col gap-4">
        <h2 className="text-xl">The product</h2>
        <label className="label">Name<input name="title" required defaultValue={p?.title} placeholder="Whole bean coffee, medium roast" className="field" /></label>
        <label className="label">Photo (JPG, PNG or WebP, up to 4 MB)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" className="field" />{p?.image_url && <span className="font-normal text-muted">Leave empty to keep the current photo.</span>}</label>
        <label className="label">Description<textarea name="description" rows={5} maxLength={5000} defaultValue={p?.description ?? ""} placeholder="Materials, sizes, certifications, how it's packed" className="field" /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="label">Category<select name="category" required defaultValue={p?.category ?? ""} className="field"><option value="">Choose</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="label">Made in<select name="origin_country" required defaultValue={p?.origin_country ?? country} className="field">{Object.entries(COUNTRIES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
          <label className="label">Ships from<input name="ships_from" defaultValue={p?.ships_from ?? ""} placeholder="Guadalajara, Mexico" className="field" /></label>
          <label className="label">Days until it ships<input name="lead_time_days" inputMode="numeric" required defaultValue={p?.lead_time_days ?? 5} className="field" /></label>
        </div>
      </section>
      <section className="card flex flex-col gap-4">
        <h2 className="text-xl">Price in US dollars</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="label">One unit is a<input name="unit" required defaultValue={v?.title} placeholder="5 lb bag" className="field" /></label>
          <label className="label">Price per unit ($)<input name="unit_price" inputMode="decimal" required defaultValue={fromCents(v?.unit_price_cents)} className="field" /></label>
          <label className="label">Minimum order<input name="min_order_qty" inputMode="numeric" required defaultValue={v?.min_order_qty ?? 1} className="field" /></label>
        </div>
        <fieldset className="flex flex-col gap-3"><legend className="mb-2 text-sm font-semibold">Volume prices (optional): buy more, pay less for each</legend>
          {[1, 2, 3].map((n) => (
            <div key={n} className="grid grid-cols-2 gap-4">
              <label className="label font-normal">From this many<input name={`tier_qty_${n}`} inputMode="numeric" defaultValue={tiers[n - 1]?.min_qty} className="field" /></label>
              <label className="label font-normal">Price per unit ($)<input name={`tier_price_${n}`} inputMode="decimal" defaultValue={fromCents(tiers[n - 1]?.unit_price_cents)} className="field" /></label>
            </div>
          ))}
        </fieldset>
      </section>
      <section className="card flex flex-col gap-4">
        <h2 className="text-xl">Shipping to anywhere in the US</h2>
        <p className="text-sm text-muted">Buyers see this in the total before they order, and you receive all of it. Include customs and import costs.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="label">Per order ($)<input name="shipping_base" inputMode="decimal" defaultValue={fromCents(v?.shipping_base_cents ?? 0)} className="field" /></label>
          <label className="label">Plus per unit ($)<input name="shipping_per_unit" inputMode="decimal" defaultValue={fromCents(v?.shipping_per_unit_cents ?? 0)} className="field" /></label>
          <label className="label">Free from (quantity, optional)<input name="free_shipping_min_qty" inputMode="numeric" defaultValue={v?.free_shipping_min_qty ?? ""} className="field" /></label>
        </div>
      </section>
      <section className="card grid gap-4 sm:grid-cols-3">
        {!p && <label className="label">How many do you have?<input name="stock" inputMode="numeric" required defaultValue={0} className="field" /></label>}
        <label className="label">Your product code (optional)<input name="sku" defaultValue={v?.sku === "MAIN" ? "" : v?.sku} className="field" /></label>
        <label className="label">Show it to buyers?<select name="status" defaultValue={p?.status ?? "active"} className="field"><option value="active">Yes, put it on sale</option><option value="draft">No, keep it as a draft</option></select></label>
      </section>
    </ActionForm>
  );
}
