"use client";
import { useState } from "react";
import { createCompany } from "@/app/actions/account";
import { COUNTRIES, SUPPLIER_COUNTRIES } from "@/lib/config";
import { ActionForm } from "./action-form";

export function CompanyForm({ next, startSelling }: { next: string; startSelling: boolean }) {
  const [kind, setKind] = useState(startSelling ? "supplier" : "buyer");
  const options = [["buyer", "Buy", "I'm a US business looking for products"], ["supplier", "Sell", "I make or export products in Latin America"], ["both", "Both", "I want to buy and sell"]];
  const sells = kind !== "buyer";
  return (
    <ActionForm action={createCompany} submit={sells ? "Send for verification" : "Start buying"} className="card">
      <input type="hidden" name="next" value={next} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold">What would you like to do?</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {options.map(([value, title, note]) => (
            <label key={value} className={`cursor-pointer rounded-[10px] border-2 p-4 ${kind === value ? "border-brand bg-mint" : "border-line"}`}>
              <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="mr-2 accent-brand" /><b>{title}</b>
              <span className="mt-1 block text-sm text-muted">{note}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="label">Legal business name<input name="legal_name" autoComplete="organization" required className="field" /></label>
      <label className="label">Name to show on the site (if different)<input name="display_name" className="field" /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        {sells && <label className="label">Country<select name="country" required defaultValue={kind === "both" ? "US" : ""} key={kind} className="field"><option value="">Choose</option>{[...SUPPLIER_COUNTRIES, "US"].map((c) => <option key={c} value={c}>{COUNTRIES[c]}</option>)}</select></label>}
        <label className="label">City<input name="city" className="field" /></label>
        <label className="label">State or region<input name="region" className="field" /></label>
        <label className="label">Phone<input name="phone" type="tel" autoComplete="tel" className="field" /></label>
      </div>
      {sells && (
        <>
          <label className="label">Tax ID (RFC, NIT, CNPJ, RUC or similar)<input name="tax_id" required className="field" /><span className="font-normal text-muted">Only used to verify your business. It&apos;s never shown on the site.</span></label>
          <label className="label">Website (optional)<input name="website" className="field" /></label>
          <label className="label">What do you make or sell?<textarea name="description" rows={4} maxLength={2000} className="field" /></label>
        </>
      )}
    </ActionForm>
  );
}
