import { notFound } from "next/navigation";
import { ProductForm } from "@/components/product-form";
import { requireSupplier } from "@/lib/auth";
import { getProduct } from "@/lib/queries";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Edit product");

export default async function EditProduct({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const { company } = await requireSupplier();
  const { product, variant } = await getProduct((await params).id);
  if (product.supplier.id !== company.id) notFound();
  return <div className="flex max-w-3xl flex-col gap-6"><h1 className="title">{t("Edit product")}</h1><ProductForm product={product} variant={variant} country={company.country} /></div>;
}
