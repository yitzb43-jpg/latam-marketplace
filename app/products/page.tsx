import Form from "next/form";
import Link from "@/components/link";
import { ProductGrid } from "@/components/product-card";
import { Empty } from "@/components/ui";
import { CATEGORIES, COUNTRIES, SUPPLIER_COUNTRIES } from "@/lib/config";
import { findProducts, PAGE_SIZE } from "@/lib/queries";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Products");

export default async function Products({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  const params = await searchParams;
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string).slice(0, 100) : "");
  const [q, category, origin] = [one("q"), one("category"), one("origin")];
  const page = Math.min(1000, Math.max(1, Math.floor(Number(one("page"))) || 1));
  const { products, count } = await findProducts({ q, category, origin, page });
  const link = (p: number) => `/products?${new URLSearchParams({ q, category, origin, page: String(p) })}`;
  return (
    <div className="page">
      <h1 className="title">{q ? t("Results for \"{q}\"", { q }) : category ? t(category) : t("All products")}</h1>
      <Form action="/products" key={`${q}|${category}|${origin}`} className="flex flex-wrap items-end gap-3">
        {q && <input type="hidden" name="q" value={q} />}
        <label className="label">{t("Category")}<select name="category" defaultValue={category} className="field min-w-48"><option value="">{t("All categories")}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
        </label>
        <label className="label">{t("Made in")}<select name="origin" defaultValue={origin} className="field min-w-40"><option value="">{t("Any country")}</option>{SUPPLIER_COUNTRIES.map((c) => <option key={c} value={c}>{t(COUNTRIES[c])}</option>)}</select>
        </label>
        <button className="btn-quiet btn-small">{t("Apply")}</button>
        {(q || category || origin) && <Link href="/products" className="link py-3">{t("Clear all")}</Link>}
      </Form>
      <p className="text-sm text-muted" role="status">{count === 1 ? t("1 product") : t("{count} products", { count })}</p>
      {products.length ? <ProductGrid products={products} /> : <Empty title={t("Nothing matches yet")} href="/products" action={t("See all products")}>{t("Try a different word or category.")}</Empty>}
      {count > PAGE_SIZE && (
        <nav aria-label={t("Pages")} className="flex items-center justify-center gap-4">
          {page > 1 && <Link href={link(page - 1)} className="btn-quiet btn-small">{t("Previous")}</Link>}
          <span className="text-sm">{t("Page {page} of {last}", { page, last: Math.ceil(count / PAGE_SIZE) })}</span>
          {page * PAGE_SIZE < count && <Link href={link(page + 1)} className="btn-quiet btn-small">{t("Next")}</Link>}
        </nav>
      )}
    </div>
  );
}
