-- Core tables for the marketplace.
-- Plain-language notes are on each table so a new developer (or isaac) can read this file top to bottom.
-- Money is always stored in whole cents (integers), never as decimals, so rounding can't lose a penny.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Companies and people
-- ---------------------------------------------------------------------------

create type company_kind as enum ('buyer', 'supplier', 'both');
create type verification_status as enum ('pending', 'verified', 'rejected');
create type member_role as enum ('owner', 'admin', 'member');

-- A business on the marketplace. Buyers and suppliers are both companies.
create table companies (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null,
  display_name text not null,
  kind company_kind not null,
  country char(2) not null default 'US',          -- ISO country code
  tax_id text,                                     -- EIN or local equivalent
  verification verification_status not null default 'pending',
  -- The supplier's account at the payment provider (for Stripe: their Connect account id).
  payout_account_id text unique,
  payouts_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

-- Which logged-in users belong to which company.
create table company_members (
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role member_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index on company_members (user_id);

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------

create type product_status as enum ('draft', 'active', 'archived');

create table products (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references companies(id),
  title text not null,
  description text,
  category text,
  status product_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on products (supplier_id);
create index on products (status, category);

-- One sellable version of a product ("Coffee, 5 lb bag"). Stock is tracked per variant.
create table product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  sku text not null,
  title text not null,
  unit_price_cents integer not null check (unit_price_cents > 0),
  currency char(3) not null default 'usd',
  min_order_qty integer not null default 1 check (min_order_qty > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index on product_variants (product_id, sku);

-- Volume discounts: buy at least min_qty, pay unit_price_cents each.
create table price_tiers (
  variant_id uuid not null references product_variants(id) on delete cascade,
  min_qty integer not null check (min_qty > 1),
  unit_price_cents integer not null check (unit_price_cents > 0),
  primary key (variant_id, min_qty)
);

-- ---------------------------------------------------------------------------
-- Inventory
-- ---------------------------------------------------------------------------

create table warehouses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  address jsonb,
  created_at timestamptz not null default now()
);

-- How many of a variant sit in a warehouse.
--   on_hand  = physically there
--   reserved = held for checkouts that haven't finished paying
--   available (computed) = on_hand - reserved
-- The CHECK rules are the safety net: the database itself refuses any change
-- that would make stock negative or hold more than exists.
create table stock_levels (
  variant_id uuid not null references product_variants(id) on delete cascade,
  warehouse_id uuid not null references warehouses(id) on delete cascade,
  on_hand integer not null default 0 check (on_hand >= 0),
  reserved integer not null default 0 check (reserved >= 0),
  available integer generated always as (on_hand - reserved) stored,
  updated_at timestamptz not null default now(),
  primary key (variant_id, warehouse_id),
  constraint reserved_not_more_than_on_hand check (reserved <= on_hand)
);

create type stock_reason as enum (
  'restock',          -- supplier added stock
  'count_adjustment', -- supplier corrected a miscount
  'hold',             -- checkout started
  'hold_released',    -- checkout expired or payment failed
  'sale',             -- payment confirmed, stock leaves
  'return'            -- refunded and returned, stock comes back
);

-- Every change to stock, forever. Rows are only ever added, never edited.
create table stock_movements (
  id bigint generated always as identity primary key,
  variant_id uuid not null,
  warehouse_id uuid not null,
  on_hand_change integer not null default 0,
  reserved_change integer not null default 0,
  reason stock_reason not null,
  order_id uuid,
  actor_user_id uuid,
  note text,
  created_at timestamptz not null default now(),
  foreign key (variant_id, warehouse_id) references stock_levels(variant_id, warehouse_id)
);
create index on stock_movements (variant_id, created_at);
create index on stock_movements (order_id);

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------

create type order_status as enum (
  'pending_payment',  -- stock is held, waiting for the payment
  'paid',             -- money received and held by the platform
  'shipped',
  'delivered',        -- buyer confirmed (or auto-confirmed)
  'completed',        -- supplier has been paid out
  'cancelled',        -- hold expired or payment failed, stock released
  'refund_required',  -- money arrived after the hold expired; must be refunded
  'refunded',
  'disputed'
);

-- One order = one buyer buying from one supplier.
create table orders (
  id uuid primary key default gen_random_uuid(),
  buyer_company_id uuid not null references companies(id),
  supplier_company_id uuid not null references companies(id),
  status order_status not null default 'pending_payment',
  currency char(3) not null default 'usd',
  subtotal_cents integer not null check (subtotal_cents >= 0),
  platform_fee_cents integer not null check (platform_fee_cents >= 0),
  total_cents integer not null check (total_cents >= 0),
  hold_expires_at timestamptz,
  -- Same key sent twice (double click, retry) returns the same order instead of a second one.
  idempotency_key text not null unique,
  -- Which payment provider handled this order, and its id for the payment there.
  -- Kept generic so the provider can be swapped (see lib/payments).
  payment_provider text not null default 'stripe',
  provider_payment_id text unique,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fee_not_more_than_total check (platform_fee_cents <= total_cents)
);
create index on orders (buyer_company_id, created_at desc);
create index on orders (supplier_company_id, created_at desc);
create index on orders (status, hold_expires_at);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  variant_id uuid not null references product_variants(id),
  warehouse_id uuid not null references warehouses(id),
  quantity integer not null check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents > 0),
  line_total_cents integer not null check (line_total_cents > 0)
);
create index on order_items (order_id);

create type reservation_status as enum ('active', 'converted', 'released');

-- Stock set aside for one order while the buyer pays.
create table reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  variant_id uuid not null,
  warehouse_id uuid not null,
  quantity integer not null check (quantity > 0),
  status reservation_status not null default 'active',
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (variant_id, warehouse_id) references stock_levels(variant_id, warehouse_id)
);
create index on reservations (order_id);
create index on reservations (status, expires_at);

-- ---------------------------------------------------------------------------
-- Money
-- ---------------------------------------------------------------------------

create type ledger_kind as enum (
  'charge',            -- buyer paid (positive)
  'refund',            -- money returned to buyer (negative)
  'transfer',          -- supplier's share sent to their payout account (negative)
  'transfer_reversal', -- supplier's share pulled back (positive)
  'platform_fee'       -- informational: our cut of this order
);

-- Our own record of every money movement. It should always match the payment provider.
-- provider_ref (the provider's id for the charge, transfer or refund) is unique per kind,
-- so the same event can never be booked twice.
create table ledger_entries (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders(id),
  kind ledger_kind not null,
  amount_cents integer not null,
  currency char(3) not null default 'usd',
  provider_ref text,
  created_at timestamptz not null default now(),
  unique (kind, provider_ref)
);
create index on ledger_entries (order_id);

-- Every webhook event received from the payment provider, so a repeated delivery is ignored.
create table payment_events (
  id text primary key,          -- provider-prefixed event id, e.g. stripe:evt_...
  type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

-- One row of platform-wide settings.
create table platform_settings (
  id boolean primary key default true check (id),   -- only one row allowed
  platform_fee_bps integer not null default 800 check (platform_fee_bps between 0 and 5000), -- 800 = 8.00%
  hold_minutes integer not null default 15 check (hold_minutes between 1 and 1440),
  auto_confirm_days integer not null default 7 check (auto_confirm_days between 1 and 60)
);
insert into platform_settings default values;
