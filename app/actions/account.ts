"use server";
import { redirect } from "next/navigation";
import { requireCompany, requireLogin, safeNext } from "@/lib/auth";
import { COUNTRIES, siteUrl } from "@/lib/config";
import { rpc } from "@/lib/db";
import { emailSoon } from "@/lib/email";
import { getLang, getT } from "@/lib/i18n/server";
import { friendly, type FormState } from "@/lib/errors";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseForUser } from "@/lib/supabase/server";

const text = (f: FormData, name: string, max = 200) => String(f.get(name) ?? "").trim().slice(0, max);

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  const next = safeNext(form.get("next"), "/onboarding");
  if (!email.includes("@")) return { error: "Please enter your email address." };
  if (password.length < 10) return { error: "Please use a password with at least 10 characters." };
  const supabase = await supabaseForUser();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { lang: await getLang() }, emailRedirectTo: `${siteUrl()}/auth/confirm?next=${encodeURIComponent(next)}` },
  });
  if (error) {
    console.error("sign up", error.code);
    if (error.code === "user_already_exists") return { error: "That email already has an account. Try logging in." };
    if (error.code === "weak_password") return { error: "That password is too easy to guess. Please choose another." };
    if (error.code === "over_email_send_rate_limit") return { error: "Too many sign-ups right now. Please try again in an hour." };
    return { error: "We couldn't create the account. Please check your email address and try again." };
  }
  if (data.session) redirect(next);
  return { ok: (await getT())("Almost done. We sent a link to {email}. Open it to confirm your email.", { email }) };
}

export async function logIn(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await supabaseForUser();
  const { error } = await supabase.auth.signInWithPassword({
    email: text(form, "email").toLowerCase(),
    password: String(form.get("password") ?? ""),
  });
  if (error?.code === "email_not_confirmed") return { error: "Please open the link we emailed you first, then log in." };
  if (error) return { error: "That email and password don't match. Please try again." };
  redirect(safeNext(form.get("next"), "/account"));
}

export async function logOut() {
  const supabase = await supabaseForUser();
  await supabase.auth.signOut();
  redirect("/");
}

export async function sendReset(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await supabaseForUser();
  await supabase.auth.resetPasswordForEmail(text(form, "email").toLowerCase(), {
    redirectTo: `${siteUrl()}/auth/confirm?next=/reset-password`,
  });
  // Same answer either way, so nobody can use this to find out who has an account.
  return { ok: "If that email has an account, a link to choose a new password is on its way." };
}

export async function setPassword(_: FormState, form: FormData): Promise<FormState> {
  await requireLogin("/reset-password");
  const password = String(form.get("password") ?? "");
  if (password.length < 10) return { error: "Please use a password with at least 10 characters." };
  const supabase = await supabaseForUser();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "We couldn't change the password. Ask for a new link and try again." };
  redirect("/account");
}

export async function createCompany(_: FormState, form: FormData): Promise<FormState> {
  const { user } = await requireLogin("/onboarding");
  const kind = text(form, "kind");
  const country = kind === "buyer" ? "US" : text(form, "country");
  const legal_name = text(form, "legal_name");
  if (!["buyer", "supplier", "both"].includes(kind)) return { error: "Please choose whether you want to buy or sell." };
  if (!legal_name) return { error: "Please enter your business name." };
  if (!COUNTRIES[country]) return { error: "Please choose your country." };
  if (kind !== "buyer" && !text(form, "tax_id")) return { error: "Suppliers need a tax ID so we can verify the business." };
  try {
    await rpc("create_company", {
      p_user_id: user.id,
      p_data: {
        kind, country, legal_name,
        display_name: text(form, "display_name") || legal_name,
        city: text(form, "city") || null,
        region: text(form, "region") || null,
        phone: text(form, "phone", 40) || null,
        website: text(form, "website") || null,
        tax_id: text(form, "tax_id", 60) || null,
        description: text(form, "description", 2000) || null,
      },
    });
  } catch (err) {
    return { error: friendly(err) };
  }
  emailSoon();
  redirect(kind === "buyer" ? safeNext(form.get("next"), "/products") : "/supplier");
}

export async function updateCompany(_: FormState, form: FormData): Promise<FormState> {
  const { company, role } = await requireCompany();
  if (role === "member") return { error: "Only the owner or an admin can change this." };
  const display_name = text(form, "display_name");
  if (!display_name) return { error: "Please enter the name buyers and suppliers should see." };
  const { error } = await supabaseAdmin()
    .from("companies")
    .update({
      display_name,
      city: text(form, "city") || null,
      region: text(form, "region") || null,
      description: text(form, "description", 2000) || null,
    })
    .eq("id", company.id);
  if (error) return { error: friendly(error) };
  return { ok: "Saved." };
}
