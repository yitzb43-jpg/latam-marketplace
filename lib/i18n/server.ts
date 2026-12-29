import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import es from "./samples-es.json";
import he from "./samples-he.json";
import { isLang, translator, type Lang } from "./translate";

// The language someone picked, or else the first one their browser asks for that we have.
export const getLang = cache(async (): Promise<Lang> => {
  const picked = (await cookies()).get("lang")?.value;
  if (isLang(picked)) return picked;
  const wanted = ((await headers()).get("accept-language") ?? "").toLowerCase().split(",").map((x) => x.trim().slice(0, 2).replace("iw", "he")); // "iw" is an old code for Hebrew
  return wanted.find(isLang) ?? "en";
});

// Pages and server actions: const t = await getT(). Client components: useT() in ./client.
export const getT = cache(async () => translator(await getLang()));

// The made-up sample products are translated too. Real suppliers' words stay as typed.
const SAMPLES: Record<Lang, Record<string, string>> = { en: {}, es, he };
export const getSampleWords = cache(async () => {
  const words = SAMPLES[await getLang()];
  return <S extends string | null>(text: S) => (text && Object.hasOwn(words, text) ? words[text] : text) as S;
});

// export const generateMetadata = titled("My orders");
export const titled = (title: string) => async (): Promise<Metadata> => ({ title: (await getT())(title) });

// English titles of sample products whose translated title contains a word, so search works in every language.
export function sampleTitlesMatching(word: string, lang: Lang) {
  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return Object.entries(SAMPLES[lang]).filter(([en, text]) => en.length < 60 && plain(text).includes(plain(word))).map(([en]) => en);
}
