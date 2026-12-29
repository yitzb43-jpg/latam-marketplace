// Who is using the site, and what may they do? Every server action and private page starts here.
import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseAdmin } from "./supabase/admin";
import { supabaseForUser } from "./supabase/server";

export type Company = {
  id: string;
  display_name: string;
  kind: "buyer" | "supplier" | "both";
  country: string;
  city: string | null;
  region: string | null;
  description: string | null;
  verification: "pending" | "verified" | "rejected";
  payouts_enabled: boolean;
};

// The logged-in user and their company, read once per page load. Row level security applies.
export const getSession = cache(async () => {
  const supabase = await supabaseForUser();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: membership, error } = await supabase
    .from("company_members")
    .select("role, company:companies(id, display_name, kind, country, city, region, description, verification, payouts_enabled)")
    .eq("user_id", data.user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const company = (membership?.company ?? null) as unknown as Company | null;
  return {
    user: { id: data.user.id, email: data.user.email ?? "" },
    company,
    role: (membership?.role ?? null) as "owner" | "admin" | "member" | null,
    canBuy: company ? company.kind !== "supplier" : false,
    canSell: company ? company.kind !== "buyer" : false,
  };
});

export async function requireLogin(next = "/account") {
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(next)}`);
  return session;
}

export async function requireCompany(next = "/account") {
  const session = await requireLogin(next);
  if (!session.company) redirect(`/onboarding?next=${encodeURIComponent(next)}`);
  return { ...session, company: session.company };
}

export async function requireSupplier() {
  const session = await requireCompany("/supplier");
  if (!session.canSell) redirect("/sell");
  return session;
}

export const isAdmin = cache(async (userId: string) => {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return false;
  const { data, error } = await supabaseAdmin().rpc("is_platform_admin", { p_user_id: userId });
  if (error) throw error;
  return data === true;
});

export async function requireAdmin() {
  const session = await requireLogin("/admin");
  if (!(await isAdmin(session.user.id))) redirect("/");
  return session;
}

// Only allow links back into this site after login (never to another website).
export function safeNext(next: unknown, fallback = "/") {
  return typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : fallback;
}
