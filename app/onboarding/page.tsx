import { redirect } from "next/navigation";
import { CompanyForm } from "@/components/company-form";
import { requireLogin, safeNext } from "@/lib/auth";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Your business");

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ next?: string; kind?: string }> }) {
  const t = await getT();
  const params = await searchParams;
  const session = await requireLogin("/onboarding");
  if (session.company) redirect(safeNext(params.next, "/account"));
  return (
    <div className="page max-w-2xl">
      <h1 className="title">{t("Tell us about your business")}</h1>
      <CompanyForm next={safeNext(params.next, "/products")} startSelling={params.kind === "supplier"} />
    </div>
  );
}
