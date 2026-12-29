// Every sentence on the site is written in English inside t("..."). Other languages come
// from es.json and he.json, keyed by that English sentence; anything missing shows in English.
// To add a language: add its file and its name here, its samples-xx.json in server.ts, its name
// in tests/languages.mjs, and its code in next.config.ts (so cached pages are kept apart).
import es from "./es.json";
import he from "./he.json";

export const LANGUAGES = { en: "English", es: "Español", he: "עברית" } as const;
export type Lang = keyof typeof LANGUAGES;
export const isLang = (x: unknown): x is Lang => typeof x === "string" && Object.hasOwn(LANGUAGES, x);

type Words = Record<string, string>;
type Vars = Record<string, string | number>;
const WORDS: Record<Lang, Words> = { en: {}, es, he };
const LOCALE: Record<Lang, string> = { en: "en-US", es: "es-MX", he: "he-IL" };
const RIGHT_TO_LEFT: Lang[] = ["he"];

export type T = {
  (english: string, vars?: Vars): string;
  lang: Lang;
  dir: "ltr" | "rtl";
  /** Keeps a mixed bit of text (a name, "−$5.00") in one piece inside a right-to-left sentence. */
  keep: (text: string) => string;
  day: (iso: string | null | undefined) => string;
  dayTime: (iso: string) => string;
};

export function translator(lang: Lang): T {
  const words = WORDS[lang];
  const dir: T["dir"] = RIGHT_TO_LEFT.includes(lang) ? "rtl" : "ltr";
  const keep = (text: string) => (dir === "rtl" ? `\u2068${text}\u2069` : text);
  // Names people typed in English must not get tangled up with the Hebrew around them.
  const show = (value: string | number) => (/[A-Za-z]/.test(String(value)) ? keep(String(value)) : String(value));
  const t = (english: string, vars?: Vars) => {
    const text = Object.hasOwn(words, english) ? words[english] : english;
    return vars ? text.replace(/\{(\w+)\}/g, (whole, name) => (name in vars ? show(vars[name]) : whole)) : text;
  };
  return Object.assign(t, {
    lang, dir, keep,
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
