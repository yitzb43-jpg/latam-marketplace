"use client";
import { startTransition, useActionState } from "react";
import { useT } from "@/lib/i18n/client";
import type { FormState } from "@/lib/errors";

const PAUSE_MS = 450;

// A form that runs a server action, shows its message, and can't be sent twice by accident.
export function ActionForm({
  action, submit, busy, className = "", buttonClass = "btn", confirm: question, children, hideOnOk, after,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submit: string;
  busy?: string;
  className?: string;
  buttonClass?: string;
  confirm?: string;
  hideOnOk?: boolean;
  children?: React.ReactNode;
  after?: React.ReactNode; // shown next to the success message
}) {
  const t = useT();
  // The short pause lets people see that something happened, even when the server is instant.
  const [state, run, pending] = useActionState(async (before: FormState, form: FormData) => {
    const [after] = await Promise.all([action(before, form), new Promise((done) => setTimeout(done, PAUSE_MS))]);
    return after;
  }, {});
  if (hideOnOk && state.ok) return <p role="status" className="pop rounded-lg bg-mint p-4 font-semibold text-brand-dark">{t(state.ok)}</p>;
  return (
    <form
      onSubmit={(e) => {
        // Keeps what was typed if the server finds a mistake (a plain form action would clear it).
        e.preventDefault();
        if (question && !window.confirm(question)) return;
        const form = e.currentTarget;
        const data = new FormData(form, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => run(data));
      }}
      className={`flex flex-col gap-4 ${className}`}
    >
      {children}
      {state.error && <p role="alert" className="pop rounded-lg bg-orange-50 p-3 text-sm font-semibold text-rust">{t(state.error)}</p>}
      {state.ok && <p role="status" className="pop rounded-lg bg-mint p-3 text-sm font-semibold text-brand-dark">{t(state.ok)} {after}</p>}
      <button disabled={pending} data-busy={pending || undefined} className={buttonClass}>{pending ? busy ?? t("One moment…") : submit}</button>
    </form>
  );
}
