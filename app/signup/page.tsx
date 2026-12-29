import Link from "@/components/link";
import { signUp } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { safeNext } from "@/lib/auth";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Sign up");

export default async function SignUp({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const t = await getT();
  const wanted = safeNext((await searchParams).next, "/onboarding");
  const next = wanted.startsWith("/onboarding") ? wanted : `/onboarding?next=${encodeURIComponent(wanted)}`;
  return (
    <div className="page max-w-md">
      <h1 className="title">{t("Create your account")}</h1>
      <p className="text-muted">{t("Free for buyers. For businesses only.")}</p>
      <ActionForm action={signUp} submit={t("Create account")} className="card" hideOnOk>
        <input type="hidden" name="next" value={next} />
        <label className="label">{t("Work email")}<input name="email" type="email" autoComplete="email" required className="field" /></label>
        <label className="label">{t("Password")}<input name="password" type="password" autoComplete="new-password" minLength={10} required className="field" /><span className="font-normal text-muted">{t("At least 10 characters")}</span></label>
      </ActionForm>
      <p>{t("Already have an account?")}{" "}<Link href="/login" className="link">{t("Log in")}</Link></p>
    </div>
  );
}
