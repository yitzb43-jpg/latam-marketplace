import Link from "@/components/link";
import { requireAdmin } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  await requireAdmin();
  return <div className="page"><nav aria-label={t("Admin")} className="flex gap-5 border-b border-line">{[["/admin", "Overview"], ["/admin/orders", "Orders"]].map(([href, name]) => <Link key={href} href={href} className="py-3 font-semibold text-ink no-underline">{t(name)}</Link>)}</nav>{children}</div>;
}
