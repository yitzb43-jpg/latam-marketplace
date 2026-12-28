import type { Metadata } from "next";
import { setPassword } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { requireLogin } from "@/lib/auth";

export const metadata: Metadata = { title: "New password" };

export default async function Reset() {
  await requireLogin("/reset-password");
  return (
    <div className="page max-w-md">
      <h1 className="title">Choose a new password</h1>
      <ActionForm action={setPassword} submit="Save password" className="card">
        <label className="label">New password<input name="password" type="password" autoComplete="new-password" minLength={10} required className="field" /></label>
      </ActionForm>
    </div>
  );
}
