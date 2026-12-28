import Link from "next/link";
import { ProductGrid } from "@/components/product-card";
import { Empty } from "@/components/ui";
import { CATEGORIES } from "@/lib/config";
import { findProducts } from "@/lib/queries";

const STEPS = [
  ["See the full price", "Goods, shipping and total are on the product page. Buying more lowers the price per unit."],
  ["Pay safely", "Your payment is held while the supplier prepares and ships your order."],
  ["Confirm it arrived", "The supplier is paid once your order arrives. If something's wrong, tell us and the payment stays on hold."],
];

export default async function Home() {
  const { products } = await findProducts({ limit: 8 });
  return (
    <>
      <section className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-14 sm:px-6 sm:py-20">
          <h1 className="max-w-3xl text-4xl leading-[1.05] sm:text-[56px]">Buy wholesale direct from Latin American makers</h1>
          <p className="max-w-xl text-lg text-muted">Verified suppliers in Mexico and South America, shipping to US businesses. You see the full price up front, and your payment is held until the order arrives.</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/products" className="btn">Browse products</Link>
            <Link href="/sell" className="btn-quiet">Become a supplier</Link>
          </div>
        </div>
      </section>
      <div className="page gap-10">
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl">Shop by category</h2>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {CATEGORIES.map((c) => (
              <li key={c}><Link href={`/products?category=${encodeURIComponent(c)}`} className="flex h-full min-h-16 items-center rounded-xl border border-line bg-white p-4 font-semibold text-ink no-underline hover:border-brand">{c}</Link></li>
            ))}
          </ul>
        </section>
        <section className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-4"><h2 className="text-2xl">New on the marketplace</h2><Link href="/products" className="link">See all</Link></div>
          {products.length ? <ProductGrid products={products} /> : <Empty title="The first suppliers are joining now" href="/sell" action="Become a supplier">Products will appear here as soon as suppliers are verified.</Empty>}
        </section>
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl">How your payment is protected</h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="card"><span className="font-display text-2xl font-bold text-brand">{i + 1}</span><h3 className="mt-1 text-lg font-bold">{title}</h3><p className="mt-1 text-muted">{body}</p></li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
