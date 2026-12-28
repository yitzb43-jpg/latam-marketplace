import type { Metadata } from "next";
import Link from "next/link";
import { updateCompany } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { requireCompany } from "@/lib/auth";

export const metadata: Metadata = { title: "Account" };

export default async function Account() {
  const { user, company, canSell, canBuy, role } = await requireCompany();
  return (
    <div className="page max-w-2xl">
      <h1 className="title">{company.display_name}</h1>
      <p className="text-muted">Logged in as {user.email}</p>
      <div className="flex flex-wrap gap-3">
        {canBuy && <Link href="/orders" className="btn">My orders</Link>}
        {canSell && <Link href="/supplier" className="btn">Selling</Link>}
        <Link href="/quotes" className="btn-quiet">Quotes</Link>
        <Link href="/reset-password" className="btn-quiet">Change password</Link>
      </div>
      {role !== "member" && (
        <ActionForm action={updateCompany} submit="Save" className="card">
          <h2 className="text-xl">Company profile</h2>
          <label className="label">Name shown on the site<input name="display_name" defaultValue={company.display_name} required className="field" /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="label">City<input name="city" defaultValue={company.city ?? ""} className="field" /></label>
            <label className="label">State or region<input name="region" defaultValue={company.region ?? ""} className="field" /></label>
          </div>
          <label className="label">About your business<textarea name="description" rows={4} maxLength={2000} defaultValue={company.description ?? ""} className="field" /></label>
        </ActionForm>
      )}
    </div>
  );
}
