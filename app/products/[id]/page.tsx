import type { Metadata } from "next";
import Link from "@/components/link";
import { BuyBox } from "@/components/buy-box";
import { ProductPhoto, SampleTag, Shield, Stars, Verified } from "@/components/ui";
import { COUNTRIES } from "@/lib/config";
import { getProduct } from "@/lib/queries";
import { supabaseForUser } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { product } = await getProduct((await params).id);
  return { title: product.title, description: product.description?.slice(0, 160) };
}

export default async function ProductPage({ params }: Props) {
  const t = await getT();
  const { product: p, variant, inStock } = await getProduct((await params).id);
  const { data: reviews } = await (await supabaseForUser())
    .from("reviews").select("order_id, rating, body, created_at").eq("product_id", p.id).order("created_at", { ascending: false }).limit(50);
  const average = reviews?.length ? reviews.reduce((n, r) => n + r.rating, 0) / reviews.length : 0;
  return (
    <div className="page">
      <nav aria-label={t("Breadcrumb")} className="flex flex-wrap gap-2 text-sm text-muted">
        <Link href="/products" className="text-muted">{t("All products")}</Link>
        {p.category && <><span aria-hidden>/</span><Link href={`/products?category=${encodeURIComponent(p.category)}`} className="text-muted">{t(p.category)}</Link></>}
      </nav>
      {p.status !== "active" && <p role="status" className="rounded-lg bg-gold/30 p-3 font-semibold">{t("This product is a draft. Only you can see it.")}</p>}
      <div className="grid items-start gap-8 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <ProductPhoto id={p.id} src={p.image_url} alt={p.title} large className="aspect-[4/3] w-full rounded-2xl" />
          {p.supplier.is_sample && p.image_url && <p className="text-xs text-muted">{t("Sample product.")}{" "}<Link href="/photo-credits" className="text-muted">{t("Photo credits")}</Link></p>}
        </div>
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <h1 className="title"><bdi>{p.title}</bdi></h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px]">
              <Link href={`/suppliers/${p.supplier.id}`} className="link"><bdi>{p.supplier.display_name}</bdi></Link>
              {p.supplier.is_sample ? <SampleTag /> : <Verified />}
              {p.ships_from && <span className="text-muted">{t("Ships from {shipsFrom}", { shipsFrom: p.ships_from })}</span>}
            </div>
            {reviews && reviews.length > 0 && <Stars rating={average} count={reviews.length} />}
          </div>
          <BuyBox productId={p.id} variant={variant} inStock={inStock} leadTimeDays={p.lead_time_days} />
          <Shield title={t("Your payment is protected")}>{t("We hold your money until the order arrives. If it isn't as described, tell us before you confirm and the supplier isn't paid while we sort it out.")}</Shield>
        </div>
      </div>
      <section className="grid gap-4 md:grid-cols-3">
        <div className="card md:col-span-2"><h2 className="text-lg">{t("Details")}</h2><p className="mt-1.5 whitespace-pre-line text-muted" dir={p.description ? "auto" : undefined}>{p.description || t("The supplier hasn't added a description yet.")}</p></div>
        <div className="card">
          <h2 className="text-lg">{t("Shipping")}</h2>
          <ul className="mt-1.5 flex flex-col gap-1 text-muted">
            <li>{p.lead_time_days === 1 ? t("Ready to ship in 1 day") : t("Ready to ship in {days} days", { days: p.lead_time_days })}</li>
            {p.origin_country && <li>{t("Made in {country}", { country: t(COUNTRIES[p.origin_country]) })}</li>}
            {p.ships_from && <li>{t("Ships from {shipsFrom}", { shipsFrom: p.ships_from })}</li>}
          </ul>
        </div>
      </section>
      {reviews && reviews.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl">{t("Reviews from buyers")}</h2>
          {reviews.map((r) => <div key={r.order_id} className="card flex flex-col gap-1"><Stars rating={r.rating} />{r.body && <p dir="auto">{r.body}</p>}<p className="text-sm text-muted">{t.day(r.created_at)}</p></div>)}
        </section>
      )}
    </div>
  );
}
