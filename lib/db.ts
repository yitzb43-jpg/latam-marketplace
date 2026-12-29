import { supabaseAdmin } from "./supabase/admin";

// Calls a database function. If the database cancels it because of a lock conflict
// (deadlock or serialization failure; the change is fully rolled back in that case),
// it tries again a couple of times with a short random pause.
const RETRYABLE = new Set(["40P01", "40001"]);

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await supabaseAdmin().rpc(fn, args);
    if (!error) return data as T;
    if (!RETRYABLE.has(error.code) || attempt >= 3) throw error;
    await new Promise((r) => setTimeout(r, 25 * attempt + Math.random() * 50));
  }
}
