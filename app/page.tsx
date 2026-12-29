import Link from "@/components/link";
import { ProductGrid } from "@/components/product-card";
import { Empty, Photo } from "@/components/ui";
import { CATEGORIES, CATEGORY_PHOTOS, HERO_PHOTOS } from "@/lib/config";
import { findProducts } from "@/lib/queries";
import { getT } from "@/lib/i18n/server";

const STEPS = [
  ["See the full price", "Goods, shipping and total are on the product page. Buying more lowers the price per unit."],
  ["Pay safely", "Your payment is held while the supplier prepares and ships your order."],
  ["Confirm it arrived", "The supplier is paid once your order arrives. If something's wrong, tell us and the payment stays on hold."],
];

export default async function Home() {
  const t = await getT();
  const { products } = await findProducts({ limit: 12 });
  return (
    <>
      <section className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 pb-6 pt-7 sm:px-6 sm:pb-10 sm:pt-16">
          <h1 className="max-w-3xl text-[32px] leading-[1.08] sm:text-[56px]">{t("Buy wholesale direct from Latin American makers")}</h1>
          <p className="max-w-xl text-muted sm:text-lg">{t("Verified suppliers in Mexico and South America, shipping to US businesses. You see the full price up front, and your payment is held until the order arrives.")}</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/products" className="btn max-sm:px-3.5">{t("Browse products")}</Link>
            <Link href="/sell" className="btn-quiet max-sm:px-3.5">{t("Become a supplier")}</Link>
          </div>
        </div>
        {/* Two copies side by side, so the strip can scroll forever without a jump. */}
        <div aria-hidden className="strip overflow-hidden pb-8">
          <div className="strip-inner flex w-max">
            {[...HERO_PHOTOS, ...HERO_PHOTOS].map((src, i) => <Photo key={i} src={src} alt="" className="me-3 aspect-[4/3] w-44 rounded-2xl sm:me-4 sm:w-64" />)}
          </div>
        </div>
      </section>
      <div className="page gap-10">
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl">{t("Shop by category")}</h2>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {CATEGORIES.map((c) => (
              <li key={c}><Link href={`/products?category=${encodeURIComponent(c)}`} className="tile relative flex aspect-[4/3] items-end overflow-hidden rounded-2xl text-white no-underline"><Photo src={CATEGORY_PHOTOS[c]} alt="" className="zoom absolute inset-0 size-full" /><span className="relative w-full bg-gradient-to-t from-black/85 to-transparent p-3 pt-12 font-semibold leading-tight sm:p-4 sm:pt-14">{t(c)}</span></Link></li>
            ))}
          </ul>
        </section>
        <section className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-4"><h2 className="text-2xl">{t("New on the marketplace")}</h2><Link href="/products" className="link">{t("See all")}</Link></div>
          {products.length ? <ProductGrid products={products} /> : <Empty title={t("The first suppliers are joining now")} href="/sell" action={t("Become a supplier")}>{t("Products will appear here as soon as suppliers are verified.")}</Empty>}
        </section>
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl">{t("How your payment is protected")}</h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="card"><span className="font-display text-2xl font-bold text-brand">{i + 1}</span><h3 className="mt-1 text-lg font-bold">{t(title)}</h3><p className="mt-1 text-muted">{t(body)}</p></li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
