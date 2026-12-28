import type { Metadata } from "next";
import Link from "next/link";
import { signUp } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { safeNext } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign up" };

export default async function SignUp({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const wanted = safeNext((await searchParams).next, "/onboarding");
  const next = wanted.startsWith("/onboarding") ? wanted : `/onboarding?next=${encodeURIComponent(wanted)}`;
  return (
    <div className="page max-w-md">
      <h1 className="title">Create your account</h1>
      <p className="text-muted">Free for buyers. For businesses only.</p>
      <ActionForm action={signUp} submit="Create account" className="card" hideOnOk>
        <input type="hidden" name="next" value={next} />
        <label className="label">Work email<input name="email" type="email" autoComplete="email" required className="field" /></label>
        <label className="label">Password<input name="password" type="password" autoComplete="new-password" minLength={10} required className="field" /><span className="font-normal text-muted">At least 10 characters</span></label>
      </ActionForm>
      <p>Already have an account? <Link href="/login" className="link">Log in</Link></p>
    </div>
  );
}
