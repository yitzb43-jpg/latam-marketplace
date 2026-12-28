import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductForm } from "@/components/product-form";
import { requireSupplier } from "@/lib/auth";
import { getProduct } from "@/lib/queries";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProduct({ params }: { params: Promise<{ id: string }> }) {
  const { company } = await requireSupplier();
  const { product, variant } = await getProduct((await params).id);
  if (product.supplier.id !== company.id) notFound();
  return <div className="flex max-w-3xl flex-col gap-6"><h1 className="title">Edit product</h1><ProductForm product={product} variant={variant} country={company.country} /></div>;
}
