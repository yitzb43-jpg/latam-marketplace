# SoderSource

A B2B marketplace: US businesses buy wholesale from suppliers in Mexico and South America. The
platform holds the payment until delivery and then pays the supplier, minus a platform fee.

**Stack:** Next.js (website and server code) · Supabase (Postgres database, logins, photos)
· Stripe Connect (payments and supplier payouts) · hosted on Netlify.

Design canvas: https://claude.ai/code/artifact/8e5fc924-0f1a-4bbd-ab5f-b09e7923f03f
(exported copy in `design/canvas/`; see the "Build plan (USA)" page).

## How the important parts work

### Stock can never be oversold
All stock changes go through database functions in
`supabase/migrations/20261214000200_stock_and_order_functions.sql`. Each call is one
all-or-nothing transaction.

- `place_order` locks the item's stock rows (`SELECT … FOR UPDATE`), checks what's available,
  holds the stock and creates the order. If anything is short, nothing is saved.
- `confirm_payment` turns the hold into a sale, only when Stripe's webhook says the money arrived.
- `release_expired_holds` runs every minute (pg_cron) and puts unpaid holds back on sale.
- `CHECK` rules on `stock_levels` make negative stock impossible even if code has a bug.
- `stock_movements` is an append-only history of every change.

### Money is always accounted for
- An order is only marked paid from the payment webhook (`app/api/payments/webhook`), never the browser.
- Every payment call uses an idempotency key, so retries and double clicks never charge or pay twice.
- Every webhook event is stored in `payment_events`; repeats are ignored.
- `ledger_entries` records each charge, fee, transfer and refund and should always match the provider.
- Flow: buyer pays → money held on the platform (escrow-style) → supplier ships → buyer confirms
  delivery → supplier's share is paid out (`lib/services/orders.ts`).
- A payment that arrives after the hold expired is refunded automatically.

### Built to be swapped
- **Payments** sit behind one interface, `lib/payments/types.ts`. There are two: Stripe
  Connect (`stripe.ts`) and pretend payments for demos (`test.ts`). To use another processor or a licensed escrow
  service, implement the same interface and register it in `lib/payments/index.ts`; set
  `PAYMENT_PROVIDER`. Checkout, payouts, refunds and the database don't change.
- **Database**: plain Postgres. Supabase hosts it, but the migrations run on any Postgres 16.
- **Hosting**: a standard Next.js app; it runs on Netlify, and any Node host works.
- Database calls that hit a lock conflict are retried automatically (`lib/db.ts`).

### Who can see what
Row level security (`…_row_level_security.sql`): anyone can browse active products and stock counts;
buyers see only their own orders, and suppliers see theirs once paid; the ledger and Stripe data are server-only;
tax IDs and Stripe account IDs are never sent to browsers.

## Where things are

| Folder | What's in it |
|---|---|
| `app/` | One folder per page. `app/actions/` holds everything a form can do |
| `components/` | Shared pieces of the screens |
| `lib/config.ts` | Site name, categories, countries |
| `lib/services/orders.ts` | Placing orders, payouts, refunds, the hourly job |
| `lib/payments/` | Payment providers: `stripe.ts`, and `test.ts` for demos |
| `supabase/migrations/` | The database, in order. Never edit an old file; add a new one |
| `supabase/sample-data.sql` | Made-up suppliers for demos |

| Address | Who calls it | What |
|---|---|---|
| `POST /api/payments/webhook` | Stripe | confirm payments, bank transfers, refunds, disputes |
| `GET /api/cron/settle` | hourly job | confirm old deliveries, pay suppliers, retry refunds |

## Running it

```bash
npm install
npx supabase start           # a private copy of the database on your computer (needs Docker)
cp .env.example .env.local   # fill in the values that command prints
npm run dev                  # http://localhost:3000
```

Make yourself an admin (use the email you signed up with, in lower case):
`insert into platform_admins values ('you@example.com');`

## Cart, emails and languages

- **Cart** (`lib/cart.ts`): kept in a cookie, so it works before logging in. Each supplier is checked
  out as its own order, because each one ships, is paid and can be refunded separately.
- **Emails** (`lib/email`): the database queues them (`email_outbox`) in the same transaction as the
  change they're about; the server sends them right after, and the hourly job retries. Off until
  `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` and `EMAIL_FROM` are set. The words are in `write.ts`.
- **Spanish and Hebrew** (`lib/i18n`): write English inside `t("...")` and add the translations to
  `es.json` and `he.json`. Hebrew pages run right to left, so use `ms-`/`me-`/`text-start` instead of
  `ml-`/`mr-`/`text-left`, and `<bdi>` around names people typed. `node tests/languages.mjs` lists anything missing; CI runs it. What suppliers and buyers type is
  shown as typed. Supabase's own sign-up and password emails are edited in its dashboard.

## Keeping hosting cheap

- **Netlify's free plan** has 300 credits a month; when they run out the site pauses. Each production
  deploy costs 15, each GB sent 20, each GB-hour of code 10. So: batch changes into few deploys.
- Public pages are kept by Netlify for a minute for people who aren't logged in (`next.config.ts`).
- Links load when tapped, not in the background: import `Link` from `components/link.tsx`.
- **Photos** (`components/photo-field.tsx`, `lib/photos.ts`): shrunk in the browser and sent straight
  to Supabase Storage as a large and a small copy; they never pass through Netlify.

## Before taking real money

- Stripe: create the account, turn on Connect, set the four Stripe values in `.env.example`, set
  `PAYMENT_PROVIDER=stripe`, and add a webhook to `/api/payments/webhook` for `payment_intent.*`,
  `refund.*`, `charge.dispute.created` and (from connected accounts) `account.updated`.
- Ask Stripe which supplier countries it can pay out to from a US account, and whether
  cross-border transfers may be tied to the buyer's charge (`source_transaction` in `stripe.ts`).
- Email: Supabase's built-in email only reaches your own team. Add an email service under
  Authentication > Emails > SMTP so buyers and suppliers get their confirmation links.
- Suspend the sample suppliers in Admin.
- Have a lawyer review the money flow, terms and sales tax, and a developer review security.

## Tests

`tests/db/run.sh` builds a fresh Postgres database from the migrations and checks volume pricing,
fees, idempotent retries, out-of-stock refusals, payment confirmation, expired holds, late payments,
payouts, refunds with restock, the no-negative-stock rules and browser permissions. It then races
20 buyers for the last 5 items and checks that exactly 5 orders succeed. CI runs it on every pull
request.

```bash
PGHOST=/tmp PGPORT=5433 tests/db/run.sh   # point at any local Postgres 16
```

`tests/db/stress/run.sh [clients] [seconds]` is the stress test. Simulated buyers, suppliers and
payment webhooks hit the database at once: checkouts on deliberately scarce stock, payments
(including duplicate webhooks), failed payments, expiring holds, refunds with restock, payouts and
restocks. Any deadlock or unexpected error fails it. Afterwards it checks 12 rules, for example
that held stock equals active holds, that stock equals its full history, that no unit was sold
twice, that each paid order was charged exactly once and that payouts equal total minus fee.
Last local run: 90 simultaneous clients for 60 s, about 84,000 operations, 0 failures, all
12 rules held.

`tests/e2e/run.mjs` walks through the whole site in a real browser: sign-up, verification,
checkout, shipping, payouts, quotes, refunds and privacy between companies.

## Not built yet
Sales tax, inviting teammates, and refunds after a supplier was already paid (do those in Stripe).
