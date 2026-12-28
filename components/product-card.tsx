import Link from "next/link";
import { COUNTRIES } from "@/lib/config";
import { money } from "@/lib/format";
import type { ListedProduct } from "@/lib/queries";
import { Photo, SampleTag } from "./ui";

export function ProductCard({ p }: { p: ListedProduct }) {
  const v = p.product_variants[0];
  if (!v) return null;
  const low = Math.min(v.unit_price_cents, ...v.price_tiers.map((t) => t.unit_price_cents));
  return (
    <Link href={`/products/${p.id}`} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white text-ink no-underline hover:border-brand">
      <Photo src={p.image_url} alt={p.title} className="aspect-[4/3] w-full" />
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <h3 className="font-semibold leading-snug">{p.title}</h3>
        <p><span className="font-display text-xl font-bold">{low < v.unit_price_cents ? `${money(low)} to ${money(v.unit_price_cents)}` : money(v.unit_price_cents)}</span></p>
        <p className="text-sm text-muted">per {v.title} · minimum {v.min_order_qty}</p>
        <p className="mt-auto pt-2 text-sm text-muted">{p.supplier.display_name}{p.origin_country && `, ${COUNTRIES[p.origin_country]}`}</p>
        {p.supplier.is_sample && <div><SampleTag /></div>}
      </div>
    </Link>
  );
}

export function ProductGrid({ products }: { products: ListedProduct[] }) {
  return <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">{products.map((p) => <ProductCard key={p.id} p={p} />)}</div>;
}
