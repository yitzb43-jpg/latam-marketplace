import Link from "@/components/link";
import { updateCompany } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { requireCompany } from "@/lib/auth";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Account");

export default async function Account() {
  const t = await getT();
  const { user, company, canSell, canBuy, role } = await requireCompany();
  return (
    <div className="page max-w-2xl">
      <h1 className="title"><bdi>{company.display_name}</bdi></h1>
      <p className="text-muted">{t("Logged in as {email}", { email: user.email })}</p>
      <div className="flex flex-wrap gap-3">
        {canBuy && <Link href="/orders" className="btn">{t("My orders")}</Link>}
        {canSell && <Link href="/supplier" className="btn">{t("Selling")}</Link>}
        <Link href="/quotes" className="btn-quiet">{t("Quotes")}</Link>
        <Link href="/reset-password" className="btn-quiet">{t("Change password")}</Link>
      </div>
      {role !== "member" && (
        <ActionForm action={updateCompany} submit={t("Save")} className="card">
          <h2 className="text-xl">{t("Company profile")}</h2>
          <label className="label">{t("Name shown on the site")}<input name="display_name" defaultValue={company.display_name} required className="field" /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="label">{t("City")}<input name="city" defaultValue={company.city ?? ""} className="field" /></label>
            <label className="label">{t("State or region")}<input name="region" defaultValue={company.region ?? ""} className="field" /></label>
          </div>
          <label className="label">{t("About your business")}<textarea name="description" rows={4} maxLength={2000} defaultValue={company.description ?? ""} className="field" /></label>
        </ActionForm>
      )}
    </div>
  );
}
