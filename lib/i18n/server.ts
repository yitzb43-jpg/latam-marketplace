import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import samples from "./samples-es.json";
import { isLang, translator, type Lang } from "./translate";

// The language someone picked, or else the first one their browser asks for that we have.
export const getLang = cache(async (): Promise<Lang> => {
  const picked = (await cookies()).get("lang")?.value;
  if (isLang(picked)) return picked;
  const wanted = ((await headers()).get("accept-language") ?? "").toLowerCase().split(",").map((x) => x.trim().slice(0, 2));
  return wanted.find(isLang) ?? "en";
});

// Pages and server actions: const t = await getT(). Client components: useT() in ./client.
export const getT = cache(async () => translator(await getLang()));

// The made-up sample products read naturally in Spanish too. Real suppliers' words stay as typed.
const SAMPLES: Record<string, string> = samples;
export const getSampleWords = cache(async () => {
  const spanish = (await getLang()) === "es";
  return <S extends string | null>(text: S) => (spanish && text && Object.hasOwn(SAMPLES, text) ? SAMPLES[text] : text) as S;
});

// export const generateMetadata = titled("My orders");
export const titled = (title: string) => async (): Promise<Metadata> => ({ title: (await getT())(title) });

// English titles of sample products whose Spanish title contains a word, so search works in Spanish.
export function sampleTitlesMatching(word: string) {
  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return Object.entries(SAMPLES).filter(([en, es]) => en.length < 60 && plain(es).includes(plain(word))).map(([en]) => en);
}
