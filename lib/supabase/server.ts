import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Supabase client that acts as the logged-in user (row level security applies).
export async function supabaseForUser() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet) => {
          try {
            toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a place that can't set cookies; the session refresh happens elsewhere.
          }
        },
      },
    },
  );
}
