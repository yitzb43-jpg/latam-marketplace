import Form from "next/form";
import Link from "@/components/link";
import { logOut } from "@/app/actions/account";
import { setLanguage } from "@/app/actions/language";
import { LANGUAGES } from "@/lib/i18n/translate";
import { getSession, isAdmin } from "@/lib/auth";
import { readCart } from "@/lib/cart";
import { CATEGORIES, paymentProviderName, SITE_NAME } from "@/lib/config";
import { getT } from "@/lib/i18n/server";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 text-ink no-underline">
      <span aria-hidden className="flex size-9 items-center justify-center rounded-[9px] bg-brand">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F5B301" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8l8-4 8 4-8 4-8-4z" /><path d="M4 8v8l8 4 8-4V8" /></svg>
      </span>
      <span className="font-display text-[22px] font-bold tracking-tight">{SITE_NAME}</span>
    </Link>
  );
}

export async function Header() {
  const t = await getT();
  const session = await getSession();
  const admin = session ? await isAdmin(session.user.id) : false;
  const inCart = (await readCart()).length;
  const item = "press py-3 font-semibold text-ink no-underline hover:text-brand";
  return (
    <header className="border-b border-line bg-white">
      {paymentProviderName() === "test" && (
        <p className="bg-gold px-4 py-2 text-center text-sm font-semibold">{t("Test mode: this is a preview. No real money moves and nothing ships.")}</p>
      )}
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-7 gap-y-2 px-4 pt-3 sm:px-6">
        <Logo />
        <div className="ml-auto flex items-center gap-x-5 text-[15px] md:order-last md:ml-0">
          <form action={setLanguage}>{Object.entries(LANGUAGES).filter(([lang]) => lang !== t.lang).map(([lang, name]) => <button key={lang} name="lang" value={lang} lang={lang} className={item}>{name}</button>)}</form>
          <Link href="/cart" className={item}>{t("Cart")}{inCart > 0 && <span className="pop ml-1.5 rounded-full bg-gold px-2 py-0.5 text-xs font-bold">{inCart}</span>}</Link>
        </div>
        <Form action="/products" prefetch={false} role="search" className="order-last flex w-full overflow-hidden rounded-[10px] border-2 border-brand md:order-none md:w-auto md:flex-1">
          <label htmlFor="search" className="sr-only">{t("Search products")}</label>
          <input id="search" name="q" type="search" placeholder={t("Search products")} className="h-11 min-w-0 flex-1 px-4 outline-none" />
          <button className="press h-11 bg-brand px-5 font-semibold text-white">{t("Search")}</button>
        </Form>
        <nav aria-label={t("Your account")} className="flex flex-wrap items-center gap-x-5 text-[15px]">
          {session ? (
            <>
              {session.canBuy && <Link href="/orders" className={item}>{t("My orders")}</Link>}
              {session.company && <Link href="/quotes" className={item}>{t("Quotes")}</Link>}
              {session.canSell && <Link href="/supplier" className={item}>{t("Selling")}</Link>}
              {admin && <Link href="/admin" className={item}>{t("Admin")}</Link>}
              <Link href="/account" className={item}>{t("Account")}</Link>
              <form action={logOut}><button className={item}>{t("Log out")}</button></form>
            </>
          ) : (
            <>
              <Link href="/sell" className={item}>{t("Sell here")}</Link>
              <Link href="/login" className={item}>{t("Log in")}</Link>
              <Link href="/signup" className="btn btn-small">{t("Sign up")}</Link>
            </>
          )}
        </nav>
      </div>
      <nav aria-label={t("Categories")} className="mx-auto flex max-w-6xl gap-6 overflow-x-auto whitespace-nowrap px-4 text-sm sm:px-6">
        <Link href="/products" className="press py-3 font-semibold text-ink no-underline">{t("All products")}</Link>
        {CATEGORIES.map((c) => (
          <Link key={c} href={`/products?category=${encodeURIComponent(c)}`} className="press py-3 text-muted no-underline hover:text-brand">{t(c)}</Link>
        ))}
      </nav>
    </header>
  );
}

export async function Footer() {
  const t = await getT();
  return (
    <footer className="mt-10 border-t border-line bg-white text-sm text-muted">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-4 px-4 py-8 sm:px-6">
        <p>{t("{site}. Wholesale direct from Mexico and South America.", { site: SITE_NAME })}</p>
        <nav aria-label={t("Footer")} className="flex gap-6">
          <Link href="/how-it-works" className="text-muted">{t("How it works")}</Link>
          <Link href="/sell" className="text-muted">{t("Become a supplier")}</Link>
          <Link href="/photo-credits" className="text-muted">{t("Photo credits")}</Link>
        </nav>
      </div>
    </footer>
  );
}
