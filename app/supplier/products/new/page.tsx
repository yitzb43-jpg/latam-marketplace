import { ProductForm } from "@/components/product-form";
import { requireSupplier } from "@/lib/auth";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Add a product");

export default async function NewProduct() {
  const t = await getT();
  const { company } = await requireSupplier();
  return <div className="flex max-w-3xl flex-col gap-6"><h1 className="title">{t("Add a product")}</h1><ProductForm country={company.country} /></div>;
}
