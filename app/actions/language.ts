"use server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { isLang } from "@/lib/i18n/translate";
import { supabaseForUser } from "@/lib/supabase/server";

export async function setLanguage(form: FormData) {
  const lang = form.get("lang");
  if (!isLang(lang)) return;
  (await cookies()).set("lang", lang, { sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  // Remembered on the account too, so emails arrive in the same language.
  if (await getSession()) await (await supabaseForUser()).auth.updateUser({ data: { lang } });
}
