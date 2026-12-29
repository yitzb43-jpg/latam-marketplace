import Link from "@/components/link";
import { Empty } from "@/components/ui";
import { requireCompany } from "@/lib/auth";
import { money, QUOTE_STATUS } from "@/lib/format";
import { listQuotes } from "@/lib/queries";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Quotes");

export default async function Quotes() {
  const t = await getT();
  const { company, canSell } = await requireCompany("/quotes");
  const quotes = await listQuotes();
  return (
    <div className="page max-w-4xl">
      <h1 className="title">{t("Quotes")}</h1>
      {quotes.length ? (
        <ul className="flex flex-col gap-3">
          {quotes.map((q) => {
            const buying = q.buyer.id === company.id;
            return (
              <li key={q.id}><Link href={`/quotes/${q.id}`} className="card flex flex-wrap items-center justify-between gap-4 text-ink no-underline hover:border-brand">
                <div><b>{q.quantity} × <bdi>{q.variant.product.title}</bdi></b><p className="text-sm text-muted">{buying ? t("From {supplier}", { supplier: q.supplier.display_name }) : t("For {buyer}", { buyer: q.buyer.display_name })} · {t.day(q.created_at)}</p></div>
                <div className="text-end">{q.unit_price_cents && <b>{money(q.unit_price_cents * q.quantity + q.shipping_cents!)}</b>}<p className="text-sm font-semibold text-brand">{q.status === "open" && !buying ? t("Needs your price") : t(QUOTE_STATUS[q.status])}</p></div>
              </Link></li>
            );
          })}
        </ul>
      ) : <Empty title={t("No quotes yet")} href={canSell ? "/supplier" : "/products"} action={canSell ? t("Your supplier page") : t("Browse products")}>{canSell ? t("When a buyer asks you for a price, it shows up here.") : t("Choose \"Ask for a quote\" on any product to get a price for a large or custom order.")}</Empty>}
    </div>
  );
}
