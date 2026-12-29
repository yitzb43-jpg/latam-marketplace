import Link from "@/components/link";
import { COUNTRIES } from "@/lib/config";
import { money } from "@/lib/format";
import type { ListedProduct } from "@/lib/queries";
import { ProductPhoto, SampleTag } from "./ui";
import { getT } from "@/lib/i18n/server";

export async function ProductCard({ p }: { p: ListedProduct }) {
  const t = await getT();
  const v = p.product_variants[0];
  if (!v) return null;
  const low = Math.min(v.unit_price_cents, ...v.price_tiers.map((t) => t.unit_price_cents));
  return (
    <Link href={`/products/${p.id}`} className="tile group flex flex-col overflow-hidden rounded-2xl border border-line bg-white text-ink no-underline">
      <div className="relative overflow-hidden">
        <ProductPhoto id={p.id} src={p.image_url} alt={p.title} className="zoom aspect-[4/3] w-full" />
        {p.supplier.is_sample && <div className="absolute start-2 top-2"><SampleTag /></div>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3 sm:p-4">
        <h3 className="text-[15px] font-semibold leading-snug sm:text-base"><bdi>{p.title}</bdi></h3>
        <p><span className="font-display text-base font-bold sm:text-xl">{low < v.unit_price_cents ? t("{amount} to {amount2}", { amount: money(low), amount2: money(v.unit_price_cents) }) : money(v.unit_price_cents)}</span></p>
        <p className="text-sm text-muted">{t("per {title} · minimum {minOrderQty}", { title: v.title, minOrderQty: v.min_order_qty })}</p>
        <p className="mt-auto pt-2 text-sm text-muted"><bdi>{p.supplier.display_name}</bdi>{p.origin_country && `, ${t(COUNTRIES[p.origin_country])}`}</p>
      </div>
    </Link>
  );
}

export function ProductGrid({ products }: { products: ListedProduct[] }) {
  return <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">{products.map((p) => <ProductCard key={p.id} p={p} />)}</div>;
}
