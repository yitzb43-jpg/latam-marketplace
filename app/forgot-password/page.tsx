import { sendReset } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Forgot password");

export default async function Forgot() {
  const t = await getT();
  return (
    <div className="page max-w-md">
      <h1 className="title">{t("Choose a new password")}</h1>
      <ActionForm action={sendReset} submit={t("Email me a link")} className="card" hideOnOk>
        <label className="label">{t("Your email")}<input name="email" type="email" autoComplete="email" required className="field" /></label>
      </ActionForm>
    </div>
  );
}
