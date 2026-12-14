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
- An order is only marked paid from the Stripe webhook (`app/api/stripe/webhook`), never the browser.
- Every Stripe call uses an idempotency key, so retries and double clicks never charge or pay twice.
- Every webhook event is stored in `stripe_events`; repeats are ignored.
- `ledger_entries` records each charge, fee, transfer and refund and should always match Stripe.
- Flow: buyer pays → money held on the platform → supplier ships → buyer confirms delivery →
  supplier's share is transferred to their Stripe Connect account (`app/api/orders/[id]/delivered`).
- A payment that arrives after the hold expired is refunded automatically.

### Who can see what
Row level security (`…_row_level_security.sql`): anyone can browse active products and stock counts;
buyers and suppliers see only their own orders; the ledger and Stripe data are server-only;
tax IDs and Stripe account IDs are never sent to browsers.

## API (server routes)

| Route | Who | What |
|---|---|---|
| `POST /api/checkout` | buyer | hold stock, create order, start Stripe payment |
| `POST /api/stripe/webhook` | Stripe | confirm payments, release failed holds, record refunds and disputes |
| `POST /api/orders/:id/shipped` | supplier | mark shipped |
| `POST /api/orders/:id/delivered` | buyer | confirm delivery and pay the supplier |
| `POST /api/connect/onboard` | supplier | set up Stripe payouts |

## Running it

```bash
npm install
cp .env.example .env.local   # fill in Supabase and Stripe test keys
npx supabase db push         # applies supabase/migrations to your Supabase project
npm run dev                  # http://localhost:3000
stripe listen --forward-to localhost:3000/api/stripe/webhook   # local webhooks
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

## Not built yet
Screens (storefront, supplier center, buyer account, admin), login pages, auto-confirming delivery
after N days, quotes (RFQ), shipping, and email notifications.
