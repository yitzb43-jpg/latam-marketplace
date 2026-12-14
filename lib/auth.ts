import { supabaseAdmin } from "./supabase/admin";
import { supabaseForUser } from "./supabase/server";

export class HttpError extends Error {
  constructor(public status: number, message: string, public detail?: unknown) {
    super(message);
  }
}

// Who is calling? Throws 401 if nobody is logged in.
export async function requireUser() {
  const supabase = await supabaseForUser();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new HttpError(401, "not_logged_in");
  return data.user;
}

// Throws 403 unless the user belongs to the company.
export async function requireMember(userId: string, companyId: string) {
  const { data, error } = await supabaseAdmin()
    .from("company_members")
    .select("role")
    .eq("company_id", companyId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError(403, "not_a_member_of_company");
  return data.role as "owner" | "admin" | "member";
}

export function errorResponse(err: unknown) {
  if (err instanceof HttpError) {
    return Response.json({ error: err.message, detail: err.detail }, { status: err.status });
  }
  console.error(err);
  return Response.json({ error: "server_error" }, { status: 500 });
}

// Database functions raise errors like 'insufficient_stock'. Turn the expected ones into 4xx.
const BUSINESS_ERRORS: Record<string, number> = {
  insufficient_stock: 409,
  below_minimum_order: 422,
  invalid_items: 422,
  empty_order: 422,
  items_must_be_from_one_supplier: 422,
  cannot_buy_from_own_company: 422,
  idempotency_key_required: 422,
  order_not_found: 404,
  order_not_delivered: 409,
};

export function fromDbError(e: { message: string; details?: string | null }) {
  const status = BUSINESS_ERRORS[e.message];
  if (!status) return e;
  let detail: unknown = e.details;
  try {
    detail = e.details ? JSON.parse(e.details) : undefined;
  } catch {}
  return new HttpError(status, e.message, detail);
}
