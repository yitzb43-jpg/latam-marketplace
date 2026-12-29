// Sends the emails the database has queued (supabase/migrations/20261229053815_emails.sql).
import { after } from "next/server";
import { rpc } from "@/lib/db";
import { isLang, translator } from "@/lib/i18n/translate";
import { loadOrders, loadQuotes } from "@/lib/queries";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { emailIsOn, send } from "./send";
import { write, type About } from "./write";

type Queued = {
  id: number; kind: string; email: string; lang: string | null;
  order_id: string | null; quote_id: string | null; message_id: number | null; company_id: string | null;
};

// Call after anything people should hear about. Runs once the page has been answered, so
// nobody waits for it. The hourly job picks up whatever was missed.
export function emailSoon() {
  if (emailIsOn()) after(() => sendQueuedEmails().catch((err) => console.error("sending emails failed", err)));
}

export async function sendQueuedEmails() {
  const result = { sent: 0, failed: 0 };
  if (!emailIsOn()) return result;
  const queued = await rpc<Queued[]>("claim_emails", { p_limit: 25 });
  await Promise.all(queued.map(async (q) => {
    let problem: string | null = null;
    try {
      await send({ to: q.email, ...write(q.kind, await lookUp(q), translator(isLang(q.lang) ? q.lang : "en")) }, `email-${q.id}`);
      result.sent++;
    } catch (err) {
      problem = String(err);
      console.error("email not sent", q.id, q.kind, problem);
      result.failed++;
    }
    await rpc("finish_email", { p_id: q.id, p_error: problem });
  }));
  return result;
}

async function lookUp(q: Queued): Promise<About> {
  const db = supabaseAdmin();
  const [orders, quotes, message, company] = await Promise.all([
    q.order_id ? loadOrders([q.order_id]) : [],
    q.quote_id ? loadQuotes([q.quote_id]) : [],
    q.message_id ? db.from("messages").select("body").eq("id", q.message_id).maybeSingle() : null,
    q.company_id ? db.from("companies").select("display_name").eq("id", q.company_id).maybeSingle() : null,
  ]);
  return { order: orders[0], quote: quotes[0], message: message?.data?.body, company: company?.data?.display_name };
}
