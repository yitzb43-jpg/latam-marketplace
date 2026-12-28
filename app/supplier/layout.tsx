import Link from "next/link";
import { requireSupplier } from "@/lib/auth";

export default async function SupplierLayout({ children }: { children: React.ReactNode }) {
  const { company } = await requireSupplier();
  const links = [["/supplier", "Overview"], ["/supplier/products", "Products"], ["/supplier/orders", "Orders"], ["/quotes", "Quotes"], ["/supplier/payouts", "Payouts"]];
  return (
    <div className="page">
      <nav aria-label="Selling" className="flex gap-5 overflow-x-auto border-b border-line">{links.map(([href, name]) => <Link key={href} href={href} className="py-3 font-semibold text-ink no-underline hover:text-brand">{name}</Link>)}</nav>
      {company.verification === "pending" && <p role="status" className="rounded-[10px] bg-gold/30 p-4"><b>We&apos;re checking your business.</b> You can add products now. They go live once you&apos;re verified.</p>}
      {company.verification === "rejected" && <p role="status" className="rounded-[10px] bg-orange-50 p-4 text-rust"><b>Your business isn&apos;t approved to sell.</b> Your products are hidden from buyers.</p>}
      {children}
    </div>
  );
}
