import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { ProductGrid } from "@/components/product-card";
import { Empty } from "@/components/ui";
import { CATEGORIES, COUNTRIES, SUPPLIER_COUNTRIES } from "@/lib/config";
import { findProducts, PAGE_SIZE } from "@/lib/queries";

export const metadata: Metadata = { title: "Products" };

export default async function Products({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string).slice(0, 100) : "");
  const [q, category, origin] = [one("q"), one("category"), one("origin")];
  const page = Math.min(1000, Math.max(1, Math.floor(Number(one("page"))) || 1));
  const { products, count } = await findProducts({ q, category, origin, page });
  const link = (p: number) => `/products?${new URLSearchParams({ q, category, origin, page: String(p) })}`;
  return (
    <div className="page">
      <h1 className="title">{q ? `Results for "${q}"` : category || "All products"}</h1>
      <Form action="/products" key={`${q}|${category}|${origin}`} className="flex flex-wrap items-end gap-3">
        {q && <input type="hidden" name="q" value={q} />}
        <label className="label">Category
          <select name="category" defaultValue={category} className="field min-w-48"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label className="label">Made in
          <select name="origin" defaultValue={origin} className="field min-w-40"><option value="">Any country</option>{SUPPLIER_COUNTRIES.map((c) => <option key={c} value={c}>{COUNTRIES[c]}</option>)}</select>
        </label>
        <button className="btn-quiet btn-small">Apply</button>
        {(q || category || origin) && <Link href="/products" className="link py-3">Clear all</Link>}
      </Form>
      <p className="text-sm text-muted" role="status">{count === 1 ? "1 product" : `${count} products`}</p>
      {products.length ? <ProductGrid products={products} /> : <Empty title="Nothing matches yet" href="/products" action="See all products">Try a different word or category.</Empty>}
      {count > PAGE_SIZE && (
        <nav aria-label="Pages" className="flex items-center justify-center gap-4">
          {page > 1 && <Link href={link(page - 1)} className="btn-quiet btn-small">Previous</Link>}
          <span className="text-sm">Page {page} of {Math.ceil(count / PAGE_SIZE)}</span>
          {page * PAGE_SIZE < count && <Link href={link(page + 1)} className="btn-quiet btn-small">Next</Link>}
        </nav>
      )}
    </div>
  );
}
