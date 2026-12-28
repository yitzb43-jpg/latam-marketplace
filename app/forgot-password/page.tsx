import type { Metadata } from "next";
import { sendReset } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";

export const metadata: Metadata = { title: "Forgot password" };

export default function Forgot() {
  return (
    <div className="page max-w-md">
      <h1 className="title">Choose a new password</h1>
      <ActionForm action={sendReset} submit="Email me a link" className="card" hideOnOk>
        <label className="label">Your email<input name="email" type="email" autoComplete="email" required className="field" /></label>
      </ActionForm>
    </div>
  );
}
