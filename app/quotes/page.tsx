import type { Metadata } from "next";
import Link from "next/link";
import { Empty } from "@/components/ui";
import { requireCompany } from "@/lib/auth";
import { day, money, QUOTE_STATUS } from "@/lib/format";
import { listQuotes } from "@/lib/queries";

export const metadata: Metadata = { title: "Quotes" };

export default async function Quotes() {
  const { company, canSell } = await requireCompany("/quotes");
  const quotes = await listQuotes();
  return (
    <div className="page max-w-4xl">
      <h1 className="title">Quotes</h1>
      {quotes.length ? (
        <ul className="flex flex-col gap-3">
          {quotes.map((q) => {
            const buying = q.buyer.id === company.id;
            return (
              <li key={q.id}><Link href={`/quotes/${q.id}`} className="card flex flex-wrap items-center justify-between gap-4 text-ink no-underline hover:border-brand">
                <div><b>{q.quantity} × {q.variant.product.title}</b><p className="text-sm text-muted">{buying ? `From ${q.supplier.display_name}` : `For ${q.buyer.display_name}`} · {day(q.created_at)}</p></div>
                <div className="text-right">{q.unit_price_cents && <b>{money(q.unit_price_cents * q.quantity + q.shipping_cents!)}</b>}<p className="text-sm font-semibold text-brand">{q.status === "open" && !buying ? "Needs your price" : QUOTE_STATUS[q.status]}</p></div>
              </Link></li>
            );
          })}
        </ul>
      ) : <Empty title="No quotes yet" href={canSell ? "/supplier" : "/products"} action={canSell ? "Your supplier page" : "Browse products"}>{canSell ? "When a buyer asks you for a price, it shows up here." : "Choose \"Ask for a quote\" on any product to get a price for a large or custom order."}</Empty>}
    </div>
  );
}
