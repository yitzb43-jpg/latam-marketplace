import Link from "@/components/link";
import { requireSupplier } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export default async function SupplierLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  const { company } = await requireSupplier();
  const links = [["/supplier", "Overview"], ["/supplier/products", "Products"], ["/supplier/orders", "Orders"], ["/quotes", "Quotes"], ["/supplier/payouts", "Payouts"]];
  return (
    <div className="page">
      <nav aria-label={t("Selling")} className="flex gap-5 overflow-x-auto border-b border-line">{links.map(([href, name]) => <Link key={href} href={href} className="py-3 font-semibold text-ink no-underline hover:text-brand">{t(name)}</Link>)}</nav>
      {company.verification === "pending" && <p role="status" className="rounded-[10px] bg-gold/30 p-4"><b>{t("We're checking your business.")}</b>{" "}{t("You can add products now. They go live once you're verified.")}</p>}
      {company.verification === "rejected" && <p role="status" className="rounded-[10px] bg-orange-50 p-4 text-rust"><b>{t("Your business isn't approved to sell.")}</b>{" "}{t("Your products are hidden from buyers.")}</p>}
      {children}
    </div>
  );
}
