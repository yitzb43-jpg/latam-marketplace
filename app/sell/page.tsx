import Link from "@/components/link";
import { getSession } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Sell to US businesses");

export default async function Sell() {
  const t = await getT();
  const session = await getSession();
  let fee: number | null = null;
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { data } = await supabaseAdmin().from("platform_settings").select("platform_fee_bps").single();
    fee = data ? data.platform_fee_bps / 100 : null;
  }
  return (
    <div className="page max-w-3xl gap-6">
      <h1 className="text-4xl sm:text-5xl">{t("Sell to US businesses from Latin America")}</h1>
      <p className="text-lg text-muted">{t("List your products, set your own prices and get orders from US buyers. Your payment is already collected before you ship.")}</p>
      <ul className="grid gap-4 sm:grid-cols-2">
        <li className="card"><h2 className="text-lg">{t("You set the price")}</h2><p className="mt-1 text-muted">{t("Fixed prices, volume discounts, or a quote for each customer.")}</p></li>
        <li className="card"><h2 className="text-lg">{t("Paid before you ship")}</h2><p className="mt-1 text-muted">{t("The buyer pays first. We hold the money and send it to you when the order arrives.")}</p></li>
        <li className="card"><h2 className="text-lg">{fee === null ? t("One simple fee") : t("One simple fee: {fee}%", { fee })}</h2><p className="mt-1 text-muted">{t("Taken from the price of the goods when you sell. Nothing on shipping, and nothing to join.")}</p></li>
        <li className="card"><h2 className="text-lg">{t("Verified businesses only")}</h2><p className="mt-1 text-muted">{t("We check every supplier before their products go live.")}</p></li>
      </ul>
      {session?.company && !session.canSell
        ? <p className="card">{t("Your company, {company}, is set up for buying. To sell as well, sign up with a different email for now.", { company: session.company.display_name })}</p>
        : <div><Link href={session?.canSell ? "/supplier" : session ? "/onboarding?kind=supplier" : "/signup?next=/onboarding?kind=supplier"} className="btn">{session?.canSell ? t("Go to your supplier page") : t("Start selling")}</Link></div>}
    </div>
  );
}
