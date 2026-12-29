import { setPassword } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { requireLogin } from "@/lib/auth";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("New password");

export default async function Reset() {
  const t = await getT();
  await requireLogin("/reset-password");
  return (
    <div className="page max-w-md">
      <h1 className="title">{t("Choose a new password")}</h1>
      <ActionForm action={setPassword} submit={t("Save password")} className="card">
        <label className="label">{t("New password")}<input name="password" type="password" autoComplete="new-password" minLength={10} required className="field" /></label>
      </ActionForm>
    </div>
  );
}
