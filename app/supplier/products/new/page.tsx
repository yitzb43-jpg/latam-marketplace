import type { Metadata } from "next";
import { ProductForm } from "@/components/product-form";
import { requireSupplier } from "@/lib/auth";

export const metadata: Metadata = { title: "Add a product" };

export default async function NewProduct() {
  const { company } = await requireSupplier();
  return <div className="flex max-w-3xl flex-col gap-6"><h1 className="title">Add a product</h1><ProductForm country={company.country} /></div>;
}
