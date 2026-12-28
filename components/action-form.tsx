"use client";
import { startTransition, useActionState } from "react";
import type { FormState } from "@/lib/errors";

// A form that runs a server action, shows its message, and can't be sent twice by accident.
export function ActionForm({
  action, submit, busy = "One moment…", className = "", buttonClass = "btn", confirm: question, children, hideOnOk,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submit: string;
  busy?: string;
  className?: string;
  buttonClass?: string;
  confirm?: string;
  hideOnOk?: boolean;
  children?: React.ReactNode;
}) {
  const [state, run, pending] = useActionState(action, {});
  if (hideOnOk && state.ok) return <p role="status" className="rounded-lg bg-mint p-4 font-semibold text-brand-dark">{state.ok}</p>;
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
      {state.error && <p role="alert" className="rounded-lg bg-orange-50 p-3 text-sm font-semibold text-rust">{state.error}</p>}
      {state.ok && <p role="status" className="rounded-lg bg-mint p-3 text-sm font-semibold text-brand-dark">{state.ok}</p>}
      <button disabled={pending} className={buttonClass}>{pending ? busy : submit}</button>
    </form>
  );
}
