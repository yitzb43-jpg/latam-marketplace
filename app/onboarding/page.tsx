import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CompanyForm } from "@/components/company-form";
import { requireLogin, safeNext } from "@/lib/auth";

export const metadata: Metadata = { title: "Your business" };

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ next?: string; kind?: string }> }) {
  const params = await searchParams;
  const session = await requireLogin("/onboarding");
  if (session.company) redirect(safeNext(params.next, "/account"));
  return (
    <div className="page max-w-2xl">
      <h1 className="title">Tell us about your business</h1>
      <CompanyForm next={safeNext(params.next, "/products")} startSelling={params.kind === "supplier"} />
    </div>
  );
}
