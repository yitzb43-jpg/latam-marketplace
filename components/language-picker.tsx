"use client";
import { setLanguage } from "@/app/actions/language";
import { useT } from "@/lib/i18n/client";
import { LANGUAGES } from "@/lib/i18n/translate";

export function LanguagePicker() {
  const t = useT();
  return (
    <form action={setLanguage}>
      <select key={t.lang} name="lang" defaultValue={t.lang} aria-label={t("Language")} onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="press cursor-pointer bg-transparent py-3 font-semibold text-ink hover:text-brand">
        {Object.entries(LANGUAGES).map(([lang, name]) => <option key={lang} value={lang} lang={lang}>{name}</option>)}
      </select>
    </form>
  );
}
