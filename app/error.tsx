"use client";
import { useT } from "@/lib/i18n/client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useT();
  return (
    <div className="page"><div className="card flex flex-col items-center gap-3 py-12 text-center">
      <h1 className="text-xl">{t("Something went wrong on our side")}</h1>
      <p className="text-muted">{t("Nothing was charged because of this. Please try again.")}</p>
      <button onClick={reset} className="btn">{t("Try again")}</button>
    </div></div>
  );
}
