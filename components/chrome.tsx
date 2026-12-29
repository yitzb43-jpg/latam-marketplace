import Form from "next/form";
import Link from "next/link";
import { logOut } from "@/app/actions/account";
import { getSession, isAdmin } from "@/lib/auth";
import { CATEGORIES, paymentProviderName, SITE_NAME } from "@/lib/config";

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
  const session = await getSession();
  const admin = session ? await isAdmin(session.user.id) : false;
  const item = "press py-3 font-semibold text-ink no-underline hover:text-brand";
  return (
    <header className="border-b border-line bg-white">
      {paymentProviderName() === "test" && (
        <p className="bg-gold px-4 py-2 text-center text-sm font-semibold">Test mode: this is a preview. No real money moves and nothing ships.</p>
      )}
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-7 gap-y-2 px-4 pt-3 sm:px-6">
        <Logo />
        <Form action="/products" role="search" className="order-last flex w-full overflow-hidden rounded-[10px] border-2 border-brand md:order-none md:w-auto md:flex-1">
          <label htmlFor="search" className="sr-only">Search products</label>
          <input id="search" name="q" type="search" placeholder="Search products" className="h-11 min-w-0 flex-1 px-4 outline-none" />
          <button className="press h-11 bg-brand px-5 font-semibold text-white">Search</button>
        </Form>
        <nav aria-label="Your account" className="flex flex-wrap items-center gap-x-5 text-[15px]">
          {session ? (
            <>
              {session.canBuy && <Link href="/orders" className={item}>My orders</Link>}
              {session.company && <Link href="/quotes" className={item}>Quotes</Link>}
              {session.canSell && <Link href="/supplier" className={item}>Selling</Link>}
              {admin && <Link href="/admin" className={item}>Admin</Link>}
              <Link href="/account" className={item}>Account</Link>
              <form action={logOut}><button className={item}>Log out</button></form>
            </>
          ) : (
            <>
              <Link href="/sell" className={item}>Sell here</Link>
              <Link href="/login" className={item}>Log in</Link>
              <Link href="/signup" className="btn btn-small">Sign up</Link>
            </>
          )}
        </nav>
      </div>
      <nav aria-label="Categories" className="mx-auto flex max-w-6xl gap-6 overflow-x-auto whitespace-nowrap px-4 text-sm sm:px-6">
        <Link href="/products" className="press py-3 font-semibold text-ink no-underline">All products</Link>
        {CATEGORIES.map((c) => (
          <Link key={c} href={`/products?category=${encodeURIComponent(c)}`} className="press py-3 text-muted no-underline hover:text-brand">{c}</Link>
        ))}
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-10 border-t border-line bg-white text-sm text-muted">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-4 px-4 py-8 sm:px-6">
        <p>{SITE_NAME}. Wholesale direct from Mexico and South America.</p>
        <nav aria-label="Footer" className="flex gap-6">
          <Link href="/how-it-works" className="text-muted">How it works</Link>
          <Link href="/sell" className="text-muted">Become a supplier</Link>
          <Link href="/photo-credits" className="text-muted">Photo credits</Link>
        </nav>
      </div>
    </footer>
  );
}
