import Link from "@/components/link";
import { ViewTransition } from "react";
import { getT } from "@/lib/i18n/server";
import { smallPhoto } from "@/lib/photos";

export { Lines } from "./lines";

export function Shield({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-mint p-4 text-brand-dark">
      <svg aria-hidden className="shrink-0" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6l8-3z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></svg>
      <div><b>{title}</b><p className="text-sm leading-relaxed text-ink">{children}</p></div>
    </div>
  );
}

export async function Verified() {
  const t = await getT();
  return (
    <span className="inline-flex items-center gap-1 font-semibold text-brand">
      <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>{t("Verified supplier")}</span>
  );
}

export async function SampleTag() {
  const t = await getT();
  return <span className="rounded-full bg-[#fde9b0] px-2.5 py-0.5 text-xs font-semibold text-ink">{t("Sample")}</span>;
}

export async function Stars({ rating, count }: { rating: number; count?: number }) {
  const t = await getT();
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <span aria-hidden className="text-[#9a6b00]">{"★".repeat(Math.round(rating))}{"☆".repeat(5 - Math.round(rating))}</span>
      <span>{t("{rating} out of 5", { rating: rating.toFixed(1) })}{count !== undefined && ` (${count})`}</span>
    </span>
  );
}

export function Empty({ title, children, href, action }: { title: string; children?: React.ReactNode; href?: string; action?: string }) {
  return (
    <div className="card flex flex-col items-center gap-3 py-12 text-center">
      <h2 className="text-xl">{title}</h2>
      {children && <p className="max-w-md text-muted">{children}</p>}
      {href && <Link href={href} className="btn">{action}</Link>}
    </div>
  );
}

// A product's photo that glides from the list to the product page when it's opened.
export function ProductPhoto({ id, ...photo }: { id: string; src: string | null; alt: string; className?: string; large?: boolean }) {
  return <ViewTransition name={`product-${id}`} share="morph" default="none"><div><Photo {...photo} /></div></ViewTransition>;
}

// Shows the small copy unless asked for the large one.
export async function Photo({ src, alt, className = "", large = false }: { src: string | null; alt: string; className?: string; large?: boolean }) {
  const t = await getT();
  if (!src) {
    return (
      <div role="img" aria-label={t("{alt} (no photo yet)", { alt })} className={`flex items-center justify-center bg-mint text-brand ${className}`}>
        <svg aria-hidden width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M4 8l8-4 8 4-8 4-8-4z" /><path d="M4 8v8l8 4 8-4V8M12 12v8" /></svg>
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- photos are already sized for the web
  return <img src={large ? src : smallPhoto(src)} alt={alt} loading="lazy" className={`object-cover ${className}`} />;
}
