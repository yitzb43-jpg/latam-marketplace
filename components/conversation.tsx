import { sendMessage } from "@/app/actions/orders";
import { dayTime } from "@/lib/format";
import { getMessages } from "@/lib/queries";
import { ActionForm } from "./action-form";

export async function Conversation({ subject, me, other }: { subject: { order_id: string } | { quote_id: string }; me: string; other: string }) {
  const messages = await getMessages(subject);
  return (
    <section className="card flex flex-col gap-4">
      <h2 className="text-xl">Messages with {other}</h2>
      {messages.length > 0 && (
        <ul className="flex flex-col gap-3">
          {messages.map((m) => (
            <li key={m.id} className={`max-w-[85%] rounded-xl p-3 ${m.sender_company_id === me ? "self-end bg-mint" : "self-start bg-paper"}`}>
              <p className="whitespace-pre-line break-words">{m.body}</p>
              <p className="mt-1 text-xs text-muted">{m.sender_company_id === me ? "You" : other} · {dayTime(m.created_at)} ET</p>
            </li>
          ))}
        </ul>
      )}
      {/* A new key after each message empties the box. */}
      <ActionForm key={messages.length} action={sendMessage} submit="Send" buttonClass="btn-quiet btn-small self-start">
        {"order_id" in subject ? <input type="hidden" name="order" value={subject.order_id} /> : <input type="hidden" name="quote" value={subject.quote_id} />}
        <label className="label">Write a message<textarea name="body" rows={3} required maxLength={4000} className="field" /></label>
      </ActionForm>
    </section>
  );
}
