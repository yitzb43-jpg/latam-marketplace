import Link from "next/link";
import { ViewTransition } from "react";

export function Shield({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-mint p-4 text-brand-dark">
      <svg aria-hidden className="shrink-0" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6l8-3z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></svg>
      <div><b>{title}</b><p className="text-sm leading-relaxed text-ink">{children}</p></div>
    </div>
  );
}

export function Verified() {
  return (
    <span className="inline-flex items-center gap-1 font-semibold text-brand">
      <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>
      Verified supplier
    </span>
  );
}

export function SampleTag() {
  return <span className="rounded-full bg-[#fde9b0] px-2.5 py-0.5 text-xs font-semibold text-ink">Sample</span>;
}

export function Stars({ rating, count }: { rating: number; count?: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <span aria-hidden className="text-[#9a6b00]">{"★".repeat(Math.round(rating))}{"☆".repeat(5 - Math.round(rating))}</span>
      <span>{rating.toFixed(1)} out of 5{count !== undefined && ` (${count})`}</span>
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
export function ProductPhoto({ id, ...photo }: { id: string; src: string | null; alt: string; className?: string }) {
  return <ViewTransition name={`product-${id}`} share="morph" default="none"><div><Photo {...photo} /></div></ViewTransition>;
}

export function Photo({ src, alt, className = "" }: { src: string | null; alt: string; className?: string }) {
  if (!src) {
    return (
      <div role="img" aria-label={`${alt} (no photo yet)`} className={`flex items-center justify-center bg-mint text-brand ${className}`}>
        <svg aria-hidden width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M4 8l8-4 8 4-8 4-8-4z" /><path d="M4 8v8l8 4 8-4V8M12 12v8" /></svg>
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- photos are already sized for the web
  return <img src={src} alt={alt} loading="lazy" className={`object-cover ${className}`} />;
}

export function Lines({ rows, total, totalLabel }: { rows: [string, string, boolean?][]; total: string; totalLabel: string }) {
  return (
    <dl className="flex flex-col gap-2 text-[15px]">
      {rows.map(([name, value, good]) => (
        <div key={name} className="flex justify-between gap-4"><dt>{name}</dt><dd className={`text-right ${good ? "font-semibold text-brand" : ""}`}>{value}</dd></div>
      ))}
      <div className="flex justify-between gap-4 border-t border-line pt-2 text-lg font-bold"><dt>{totalLabel}</dt><dd>{total}</dd></div>
    </dl>
  );
}
