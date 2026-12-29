// Every sentence on the site is written in English inside t("..."). Spanish comes from es.json,
// keyed by that English sentence; anything missing there simply shows in English.
// To add a language: add its file here, and its name in LANGUAGES.
import es from "./es.json";

export const LANGUAGES = { en: "English", es: "Español" } as const;
export type Lang = keyof typeof LANGUAGES;
export const isLang = (x: unknown): x is Lang => typeof x === "string" && Object.hasOwn(LANGUAGES, x);

type Words = Record<string, string>;
type Vars = Record<string, string | number>;
const WORDS: Record<Lang, Words> = { en: {}, es };
const LOCALE: Record<Lang, string> = { en: "en-US", es: "es-MX" };

export type T = {
  (english: string, vars?: Vars): string;
  lang: Lang;
  day: (iso: string | null | undefined) => string;
  dayTime: (iso: string) => string;
};

export function translator(lang: Lang): T {
  const words = WORDS[lang];
  const t = (english: string, vars?: Vars) => {
    const text = Object.hasOwn(words, english) ? words[english] : english;
    return vars ? text.replace(/\{(\w+)\}/g, (whole, name) => (name in vars ? String(vars[name]) : whole)) : text;
  };
  return Object.assign(t, {
    lang,
    day: (iso: string | null | undefined) => {
      if (!iso) return "";
      // Plain dates ("2026-12-28") are calendar days: don't shift them across time zones.
      const timeZone = iso.length === 10 ? "UTC" : "America/New_York";
      return new Date(iso).toLocaleDateString(LOCALE[lang], { month: "short", day: "numeric", year: "numeric", timeZone });
    },
    dayTime: (iso: string) => new Date(iso).toLocaleString(LOCALE[lang], {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York",
    }),
  });
}
