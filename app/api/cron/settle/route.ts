// GET /api/cron/settle, called every hour by netlify/functions/settle.mts.
// Confirms old deliveries, pays suppliers and finishes refunds,
// then sends any emails still waiting. Needs the CRON_SECRET.
import { timingSafeEqual } from "node:crypto";
import { sendQueuedEmails } from "@/lib/email";
import { settleDueOrders } from "@/lib/services/orders";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    return new Response("unauthorized", { status: 401 });
  }
  return Response.json({ ...(await settleDueOrders()), emails: await sendQueuedEmails() });
}
