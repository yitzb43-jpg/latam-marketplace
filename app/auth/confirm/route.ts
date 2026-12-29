// The links in our emails (confirm your address, new password) land here.
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth";
import { siteUrl } from "@/lib/config";
import { supabaseForUser } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const next = safeNext(request.nextUrl.searchParams.get("next"), "/onboarding");
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const { error } = await (await supabaseForUser()).auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, siteUrl()));
  }
  // Opened on another device: the email is confirmed, they just need to log in here.
  return NextResponse.redirect(new URL(`/login?confirmed=1&next=${encodeURIComponent(next)}`, siteUrl()));
}
