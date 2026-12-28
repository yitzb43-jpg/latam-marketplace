import type { Metadata } from "next";
import Link from "next/link";
import { changeStock } from "@/app/actions/supplier";
import { ActionForm } from "@/components/action-form";
import { Empty, Photo } from "@/components/ui";
import { requireSupplier } from "@/lib/auth";
import { money } from "@/lib/format";
import { supabaseForUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your products" };

export default async function SupplierProducts({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { company } = await requireSupplier();
  const { data: products, error } = await (await supabaseForUser())
    .from("products")
    .select("id, title, status, image_url, product_variants(id, title, unit_price_cents, stock_levels(warehouse_id, on_hand, reserved, available))")
    .eq("supplier_id", company.id).order("created_at", { ascending: false }).limit(500);
  if (error) throw error;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="title">Products</h1><Link href="/supplier/products/new" className="btn">Add a product</Link></div>
      {(await searchParams).saved && <p role="status" className="rounded-lg bg-mint p-3 font-semibold text-brand-dark">Product saved.</p>}
      {products.length === 0 && <Empty title="Add your first product" href="/supplier/products/new" action="Add a product">A photo, a price and how many you have is enough to start.</Empty>}
      <ul className="flex flex-col gap-3">
        {products.map((p) => {
          const v = p.product_variants[0];
          const stock = v?.stock_levels[0];
          if (!v) return null;
          return (
            <li key={p.id} className="card flex flex-wrap items-center gap-4">
              <Photo src={p.image_url} alt="" className="size-16 shrink-0 rounded-[10px]" />
              <div className="min-w-48 flex-1">
                <Link href={`/products/${p.id}`} className="font-bold text-ink">{p.title}</Link>
                <p className="text-sm text-muted">{money(v.unit_price_cents)} per {v.title} · {p.status === "active" ? "On sale" : "Draft"}</p>
                <p className="text-sm">{stock?.available ?? 0} available{stock && stock.reserved > 0 && `, ${stock.reserved} being bought right now`}</p>
              </div>
              {stock && (
                <ActionForm action={changeStock} submit="Update stock" busy="Saving…" buttonClass="btn-quiet btn-small">
                  <input type="hidden" name="variant" value={v.id} /><input type="hidden" name="warehouse" value={stock.warehouse_id} />
                  <label className="label">Add or take away<input name="change" placeholder="50 or -5" className="field w-36" /></label>
                </ActionForm>
              )}
              <Link href={`/supplier/products/${p.id}`} className="btn-quiet btn-small">Edit</Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
