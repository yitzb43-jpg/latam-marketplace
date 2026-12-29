import Link from "@/components/link";
import { logIn } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { safeNext } from "@/lib/auth";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Log in");

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; confirmed?: string }> }) {
  const t = await getT();
  const params = await searchParams;
  const next = safeNext(params.next, "/account");
  return (
    <div className="page max-w-md">
      <h1 className="title">{t("Log in")}</h1>
      {params.confirmed && <p role="status" className="rounded-lg bg-mint p-3 font-semibold text-brand-dark">{t("Please log in to continue.")}</p>}
      <ActionForm action={logIn} submit={t("Log in")} className="card">
        <input type="hidden" name="next" value={next} />
        <label className="label">{t("Email")}<input name="email" type="email" autoComplete="email" required className="field" /></label>
        <label className="label">{t("Password")}<input name="password" type="password" autoComplete="current-password" required className="field" /></label>
      </ActionForm>
      <p className="flex flex-wrap justify-between gap-3"><Link href={`/signup?next=${encodeURIComponent(next)}`} className="link">{t("Create an account")}</Link><Link href="/forgot-password" className="link">{t("Forgot your password?")}</Link></p>
    </div>
  );
}
