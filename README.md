# LatAm Marketplace

A B2B marketplace: suppliers list products, buyers order them, the platform holds the payment
until delivery and then pays the supplier, minus a platform fee.

**Stack:** Next.js (website and server code) · Supabase (Postgres database, logins, file storage)
· Stripe Connect (payments and supplier payouts) · hosted on Vercel.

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
  delivery → supplier's share is paid out (`app/api/orders/[id]/delivered`).
- A payment that arrives after the hold expired is refunded automatically.

### Built to be swapped
- **Payments** sit behind one interface, `lib/payments/types.ts`. Stripe Connect is the only
  implementation today (`lib/payments/stripe.ts`). To use another processor or a licensed escrow
  service, implement the same interface and register it in `lib/payments/index.ts`; set
  `PAYMENT_PROVIDER`. Checkout, payouts, refunds and the database don't change.
- **Database**: plain Postgres. Supabase hosts it, but the migrations run on any Postgres 16.
- **Hosting**: a standard Next.js app; Vercel is the default but any Node host works.
- Database calls that hit a lock conflict are retried automatically (`lib/db.ts`).

### Who can see what
Row level security (`…_row_level_security.sql`): anyone can browse active products and stock counts;
buyers and suppliers see only their own orders; the ledger and Stripe data are server-only;
tax IDs and Stripe account IDs are never sent to browsers.

## API (server routes)

| Route | Who | What |
|---|---|---|
| `POST /api/checkout` | buyer | hold stock, create order, start Stripe payment |
| `POST /api/payments/webhook` | payment provider | confirm payments, release failed holds, record refunds and disputes |
| `POST /api/orders/:id/shipped` | supplier | mark shipped |
| `POST /api/orders/:id/delivered` | buyer | confirm delivery and pay the supplier |
| `POST /api/payouts/onboard` | supplier | set up payouts with the provider |

## Running it

```bash
npm install
cp .env.example .env.local   # fill in Supabase and Stripe test keys
npx supabase db push         # applies supabase/migrations to your Supabase project
npm run dev                  # http://localhost:3000
stripe listen --forward-to localhost:3000/api/payments/webhook   # local webhooks
```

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

## Not built yet
Screens (storefront, supplier center, buyer account, admin), login pages, auto-confirming delivery
after N days, quotes (RFQ), shipping, and email notifications.
