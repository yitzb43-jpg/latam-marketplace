import type { Metadata } from "next";
import Link from "next/link";
import { BuyBox } from "@/components/buy-box";
import { ProductPhoto, SampleTag, Shield, Stars, Verified } from "@/components/ui";
import { COUNTRIES } from "@/lib/config";
import { day } from "@/lib/format";
import { getProduct } from "@/lib/queries";
import { supabaseForUser } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { product } = await getProduct((await params).id);
  return { title: product.title, description: product.description?.slice(0, 160) };
}

export default async function ProductPage({ params }: Props) {
  const { product: p, variant, inStock } = await getProduct((await params).id);
  const { data: reviews } = await (await supabaseForUser())
    .from("reviews").select("order_id, rating, body, created_at").eq("product_id", p.id).order("created_at", { ascending: false }).limit(50);
  const average = reviews?.length ? reviews.reduce((n, r) => n + r.rating, 0) / reviews.length : 0;
  return (
    <div className="page">
      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm text-muted">
        <Link href="/products" className="text-muted">All products</Link>
        {p.category && <><span aria-hidden>/</span><Link href={`/products?category=${encodeURIComponent(p.category)}`} className="text-muted">{p.category}</Link></>}
      </nav>
      {p.status !== "active" && <p role="status" className="rounded-lg bg-gold/30 p-3 font-semibold">This product is a draft. Only you can see it.</p>}
      <div className="grid items-start gap-8 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <ProductPhoto id={p.id} src={p.image_url} alt={p.title} className="aspect-[4/3] w-full rounded-2xl" />
          {p.supplier.is_sample && p.image_url && <p className="text-xs text-muted">Sample product. <Link href="/photo-credits" className="text-muted">Photo credits</Link></p>}
        </div>
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <h1 className="title">{p.title}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px]">
              <Link href={`/suppliers/${p.supplier.id}`} className="link">{p.supplier.display_name}</Link>
              {p.supplier.is_sample ? <SampleTag /> : <Verified />}
              {p.ships_from && <span className="text-muted">Ships from {p.ships_from}</span>}
            </div>
            {reviews && reviews.length > 0 && <Stars rating={average} count={reviews.length} />}
          </div>
          <BuyBox productId={p.id} variant={variant} inStock={inStock} leadTimeDays={p.lead_time_days} />
          <Shield title="Your payment is protected">We hold your money until the order arrives. If it isn&apos;t as described, tell us before you confirm and the supplier isn&apos;t paid while we sort it out.</Shield>
        </div>
      </div>
      <section className="grid gap-4 md:grid-cols-3">
        <div className="card md:col-span-2"><h2 className="text-lg">Details</h2><p className="mt-1.5 whitespace-pre-line text-muted">{p.description || "The supplier hasn't added a description yet."}</p></div>
        <div className="card">
          <h2 className="text-lg">Shipping</h2>
          <ul className="mt-1.5 flex flex-col gap-1 text-muted">
            <li>Ready to ship in {p.lead_time_days} {p.lead_time_days === 1 ? "day" : "days"}</li>
            {p.origin_country && <li>Made in {COUNTRIES[p.origin_country]}</li>}
            {p.ships_from && <li>Ships from {p.ships_from}</li>}
          </ul>
        </div>
      </section>
      {reviews && reviews.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl">Reviews from buyers</h2>
          {reviews.map((r) => <div key={r.order_id} className="card flex flex-col gap-1"><Stars rating={r.rating} />{r.body && <p>{r.body}</p>}<p className="text-sm text-muted">{day(r.created_at)}</p></div>)}
        </section>
      )}
    </div>
  );
}
