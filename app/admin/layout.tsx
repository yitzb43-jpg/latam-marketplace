import Link from "next/link";
import { requireAdmin } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <div className="page"><nav aria-label="Admin" className="flex gap-5 border-b border-line">{[["/admin", "Overview"], ["/admin/orders", "Orders"]].map(([href, name]) => <Link key={href} href={href} className="py-3 font-semibold text-ink no-underline">{name}</Link>)}</nav>{children}</div>;
}
