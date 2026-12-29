import { notFound } from "next/navigation";
import { ProductGrid } from "@/components/product-card";
import { Empty, SampleTag, Stars, Verified } from "@/components/ui";
import { COUNTRIES } from "@/lib/config";
import { findProducts, isId } from "@/lib/queries";
import { supabaseForUser } from "@/lib/supabase/server";
import { getSampleWords, getT } from "@/lib/i18n/server";

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const say = await getSampleWords();
  const { id } = await params;
  if (!isId(id)) notFound();
  const db = await supabaseForUser();
  const [{ data: supplier }, { data: reviews }, { products }] = await Promise.all([
    db.from("companies").select("id, display_name, country, city, region, description, is_sample, verification").eq("id", id).neq("kind", "buyer").maybeSingle(),
    db.from("reviews").select("rating").eq("supplier_company_id", id).limit(1000),
    findProducts({ supplierId: id, limit: 100 }),
  ]);
  if (!supplier) notFound();
  return (
    <div className="page">
      <title>{supplier.display_name}</title>
      <section className="card flex flex-col gap-2">
        <h1 className="title"><bdi>{supplier.display_name}</bdi></h1>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {supplier.is_sample ? <SampleTag /> : supplier.verification === "verified" && <Verified />}
          <span className="text-muted">{[supplier.city, supplier.region, t(COUNTRIES[supplier.country])].filter(Boolean).join(", ")}</span>
          {reviews && reviews.length > 0 && <Stars rating={reviews.reduce((n, r) => n + r.rating, 0) / reviews.length} count={reviews.length} />}
        </div>
        {supplier.description && <p className="max-w-3xl whitespace-pre-line text-muted" dir="auto">{say(supplier.description)}</p>}
      </section>
      <h2 className="text-2xl">{t("Products")}</h2>
      {products.length ? <ProductGrid products={products} /> : <Empty title={t("No products yet")} />}
    </div>
  );
}
