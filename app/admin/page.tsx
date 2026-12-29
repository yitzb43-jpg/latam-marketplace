import { saveSettings, settleNow, setVerification } from "@/app/actions/admin";
import { ActionForm } from "@/components/action-form";
import { OrderList } from "@/components/order-list";
import { requireAdmin } from "@/lib/auth";
import { COUNTRIES } from "@/lib/config";
import { money } from "@/lib/format";
import { loadOrders } from "@/lib/queries";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Admin");

export default async function Admin() {
  const t = await getT();
  await requireAdmin();
  const db = supabaseAdmin();
  const [suppliers, settings, attention, money30] = await Promise.all([
    db.from("companies").select("id, legal_name, display_name, country, city, tax_id, phone, website, description, verification, payouts_enabled, is_sample, created_at").neq("kind", "buyer").order("created_at", { ascending: false }).limit(500),
    db.from("platform_settings").select("*").single(),
    db.from("orders").select("id").in("status", ["disputed", "refund_required"]).order("updated_at").limit(100),
    db.from("orders").select("total_cents, platform_fee_cents").in("status", ["paid", "shipped", "delivered", "completed"]).gte("paid_at", new Date(new Date().getTime() - 30 * 86_400_000).toISOString()).limit(1000),
  ]);
  for (const r of [suppliers, settings, attention, money30]) if (r.error) throw r.error;
  const problems = await loadOrders(attention.data!.map((o) => o.id));
  const waiting = suppliers.data!.filter((s) => s.verification === "pending");
  const sum = (k: "total_cents" | "platform_fee_cents") => money(money30.data!.reduce((n, o) => n + o[k], 0));
  const s = settings.data!;
  const stats: [string, string | number][] = [["Suppliers to check", waiting.length], ["Orders needing you", problems.length], ["Sales, last 30 days", sum("total_cents")], ["Your fees, last 30 days", sum("platform_fee_cents")]];
  return (
    <>
      <h1 className="title">{t("Admin")}</h1>
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">{stats.map(([name, value]) => <li key={name} className="card"><span className="text-sm text-muted">{t(name)}</span><p className="font-display text-2xl font-bold">{value}</p></li>)}</ul>
      {problems.length > 0 && <section className="flex flex-col gap-3"><h2 className="text-xl">{t("Orders needing you")}</h2><OrderList orders={problems} side="buyer" admin /></section>}
      <section className="flex flex-col gap-3">
        <h2 className="text-xl">{t("Suppliers")}</h2>
        {suppliers.data!.length === 0 && <p className="card text-muted">{t("No suppliers have signed up yet.")}</p>}
        {[...waiting, ...suppliers.data!.filter((x) => x.verification !== "pending")].map((c) => (
          <div key={c.id} className="card flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl text-[15px]">
              <b><bdi>{c.display_name}</bdi></b> {c.is_sample && <span className="text-sm text-muted">{t("(sample)")}</span>} <span className="font-semibold text-brand">{t({ pending: "Waiting for you", verified: "Verified", rejected: "Not approved" }[c.verification as string]!)}</span>
              <p><bdi>{c.legal_name}</bdi>, {[c.city, t(COUNTRIES[c.country])].filter(Boolean).join(", ")} · {t("tax ID {id}", { id: c.tax_id || t("missing") })}</p>
              <p className="text-muted">{[c.phone, c.website, t("joined {date}", { date: t.day(c.created_at) }), c.payouts_enabled ? t("payouts ready") : t("payouts not set up")].filter(Boolean).join(" · ")}</p>
              {c.description && <p className="mt-1 text-muted" dir="auto">{c.description}</p>}
            </div>
            <form action={setVerification} className="flex gap-2">
              <input type="hidden" name="company" value={c.id} />
              {c.verification !== "verified" && <button name="to" value="verified" className="btn btn-small">{t("Approve")}</button>}
              {c.verification !== "rejected" && <button name="to" value="rejected" className="btn-warn btn-small">{c.verification === "verified" ? t("Suspend") : t("Reject")}</button>}
            </form>
          </div>
        ))}
      </section>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <ActionForm action={saveSettings} submit={t("Save settings")} className="card">
          <h2 className="text-xl">{t("Settings")}</h2>
          <label className="label">{t("Your fee (% of goods, paid by the supplier)")}<input name="fee" inputMode="decimal" defaultValue={s.platform_fee_bps / 100} required className="field" /></label>
          <label className="label">{t("Minutes to finish paying")}<input name="hold" inputMode="numeric" defaultValue={s.hold_minutes} required className="field" /></label>
          <label className="label">{t("Days after expected arrival to confirm automatically")}<input name="confirm" inputMode="numeric" defaultValue={s.auto_confirm_days} required className="field" /></label>
        </ActionForm>
        <ActionForm action={async () => { "use server"; return settleNow(); }} submit={t("Run now")} buttonClass="btn-quiet" className="card">
          <h2 className="text-xl">{t("Payouts and refunds")}</h2>
          <p className="text-muted">{t("Every hour, the site confirms old deliveries, pays suppliers and retries refunds. You can also run it now.")}</p>
        </ActionForm>
      </div>
    </>
  );
}
