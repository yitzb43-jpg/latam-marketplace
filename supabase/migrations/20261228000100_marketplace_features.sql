-- Everything the screens need on top of the stock and money engine:
-- company profiles, product details, shipping prices, quotes, messages, reviews,
-- problem reports, refunds and platform admins.

-- ---------------------------------------------------------------------------
-- New columns
-- ---------------------------------------------------------------------------
alter table companies
  add column description text,
  add column city text,
  add column region text,                            -- state or province
  add column phone text,                             -- never shown publicly
  add column website text,                           -- never shown publicly
  add column is_sample boolean not null default false;  -- made-up company used for demos

alter table products
  add column image_url text,
  add column origin_country char(2),
  add column ships_from text,
  add column lead_time_days integer not null default 5 check (lead_time_days between 0 and 365);

-- Shipping is priced up front so the buyer always sees the full total:
-- a flat amount per order plus an amount per unit, free from a chosen quantity.
alter table product_variants
  add column shipping_base_cents integer not null default 0 check (shipping_base_cents >= 0),
  add column shipping_per_unit_cents integer not null default 0 check (shipping_per_unit_cents >= 0),
  add column free_shipping_min_qty integer check (free_shipping_min_qty > 0);

create type quote_status as enum ('open', 'quoted', 'accepted', 'declined', 'cancelled');

-- A buyer asks one supplier for a price; the supplier answers with an offer on the same row.
create table quotes (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  buyer_company_id uuid not null references companies(id),
  supplier_company_id uuid not null references companies(id),
  variant_id uuid not null references product_variants(id),
  quantity integer not null check (quantity > 0),
  ship_to_zip text,
  request_note text,
  status quote_status not null default 'open',
  -- The offer
  unit_price_cents integer check (unit_price_cents > 0),
  shipping_cents integer check (shipping_cents >= 0),
  offer_note text,
  valid_until timestamptz,
  order_id uuid,                                     -- set when the buyer accepts
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint offer_is_complete check (
    status not in ('quoted', 'accepted')
    or (unit_price_cents is not null and shipping_cents is not null and valid_until is not null))
);
create index on quotes (buyer_company_id, created_at desc);
create index on quotes (supplier_company_id, created_at desc);
create index on quotes (variant_id);

alter table orders
  add column number bigint generated always as identity (start with 10001),
  add column shipping_cents integer not null default 0 check (shipping_cents >= 0),
  add column ship_to jsonb,
  add column quote_id uuid references quotes(id),
  add column payment_processing boolean not null default false,  -- bank transfer sent, not cleared yet
  add column refund_restock boolean not null default false,      -- put items back when the refund lands
  add column problem_note text,
  add column carrier text,
  add column tracking_number text,
  add column estimated_arrival date,
  add column paid_at timestamptz,
  add column shipped_at timestamptz,
  add column delivered_at timestamptz,
  add column completed_at timestamptz;
create unique index on orders (number);
create index on orders (quote_id);
alter table quotes add foreign key (order_id) references orders(id);
create index on quotes (order_id);

-- Messages belong to one order or one quote. Only the two companies can read them.
create table messages (
  id bigint generated always as identity primary key,
  order_id uuid references orders(id) on delete cascade,
  quote_id uuid references quotes(id) on delete cascade,
  sender_company_id uuid not null references companies(id),
  sender_user_id uuid references auth.users(id),
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  constraint one_subject check (num_nonnulls(order_id, quote_id) = 1)
);
create index on messages (order_id, created_at);
create index on messages (quote_id, created_at);

-- One review per completed order.
create table reviews (
  order_id uuid primary key references orders(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  supplier_company_id uuid not null references companies(id),
  rating integer not null check (rating between 1 and 5),
  body text check (length(body) <= 2000),
  created_at timestamptz not null default now()
);
create index on reviews (product_id);
create index on reviews (supplier_company_id);

-- The people who run the marketplace. By email, and only once that email is confirmed.
create table platform_admins (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

create or replace function is_platform_admin(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from auth.users u join platform_admins a on a.email = lower(u.email)
    where u.id = p_user_id and u.email_confirmed_at is not null
  );
$$;

-- ---------------------------------------------------------------------------
-- Timestamps, and quotes that come back to life if their order is never paid
-- ---------------------------------------------------------------------------
create or replace function on_order_status_change()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if new.status is distinct from old.status then
    new.updated_at := now();
    if new.status = 'paid' then
      new.paid_at := coalesce(new.paid_at, now());
      new.payment_processing := false;
    elsif new.status = 'shipped' then new.shipped_at := coalesce(new.shipped_at, now());
    elsif new.status = 'delivered' then new.delivered_at := coalesce(new.delivered_at, now());
    elsif new.status = 'completed' then new.completed_at := coalesce(new.completed_at, now());
    elsif new.status = 'cancelled' then
      new.payment_processing := false;
      update quotes set status = 'quoted', order_id = null, updated_at = now()
       where order_id = new.id and status = 'accepted';
    end if;
  end if;
  return new;
end;
$$;
create trigger order_status_change before update on orders
  for each row execute function on_order_status_change();

-- ---------------------------------------------------------------------------
-- Prices
-- ---------------------------------------------------------------------------
create or replace function shipping_for(p_variant_id uuid, p_qty integer)
returns integer
language sql stable set search_path = public
as $$
  select case when free_shipping_min_qty is not null and p_qty >= free_shipping_min_qty then 0
              else shipping_base_cents + shipping_per_unit_cents * p_qty end
  from product_variants where id = p_variant_id;
$$;

-- ---------------------------------------------------------------------------
-- Checkout, now with shipping, a delivery address, negotiated quotes and a
-- "you pay exactly what you saw" check. Still one all-or-nothing transaction.
--   p_quote_id: buy at the price the supplier offered (p_items is ignored then).
--   p_expected_total_cents: the total shown to the buyer; refuses if it changed.
-- ---------------------------------------------------------------------------
drop function place_order(uuid, jsonb, text, uuid);

create function place_order(
  p_buyer_company_id uuid,
  p_items jsonb,
  p_idempotency_key text,
  p_user_id uuid default null,
  p_ship_to jsonb default null,
  p_quote_id uuid default null,
  p_expected_total_cents integer default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_supplier_id uuid;
  v_settings platform_settings;
  v_quote quotes;
  v_items jsonb := p_items;
  v_hold_until timestamptz;
  v_line record;
  v_stock record;
  v_remaining integer;
  v_take integer;
  v_price integer;
  v_subtotal integer := 0;
  v_shipping integer := 0;
  v_fee integer;
begin
  if p_idempotency_key is null or length(p_idempotency_key) < 8 then
    raise exception 'idempotency_key_required';
  end if;

  -- Same request again (double click, network retry)? Return the order we already made.
  select id into v_order_id from orders where idempotency_key = p_idempotency_key;
  if found then
    return v_order_id;
  end if;

  if p_quote_id is not null then
    select * into v_quote from quotes where id = p_quote_id;
    if not found or v_quote.buyer_company_id <> p_buyer_company_id then
      raise exception 'quote_not_found';
    end if;
    v_items := jsonb_build_array(jsonb_build_object('variant_id', v_quote.variant_id, 'quantity', v_quote.quantity));
  end if;

  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'empty_order';
  end if;

  select * into v_settings from platform_settings;
  v_hold_until := now() + make_interval(mins => v_settings.hold_minutes);

  -- Only active products of verified suppliers can be bought.
  if exists (
    select 1
    from jsonb_to_recordset(v_items) as i(variant_id uuid, quantity integer)
    left join product_variants v on v.id = i.variant_id
    left join products p on p.id = v.product_id
    left join companies c on c.id = p.supplier_id
    where v.id is null or not v.active or p.status <> 'active' or c.verification <> 'verified'
       or i.quantity is null or i.quantity <= 0
  ) then
    raise exception 'invalid_items';
  end if;

  -- Every item must come from ONE supplier.
  select min(p.supplier_id::text)::uuid, count(distinct p.supplier_id)
    into v_supplier_id, v_take
  from jsonb_to_recordset(v_items) as i(variant_id uuid, quantity integer)
  join product_variants v on v.id = i.variant_id
  join products p on p.id = v.product_id;

  if v_take is distinct from 1 then
    raise exception 'items_must_be_from_one_supplier';
  end if;
  if v_supplier_id = p_buyer_company_id then
    raise exception 'cannot_buy_from_own_company';
  end if;

  -- Create the order row first. If another request with the same key is running right now,
  -- this waits for it and then hits the unique key: we return that order instead.
  begin
    insert into orders (buyer_company_id, supplier_company_id, subtotal_cents, platform_fee_cents,
                        total_cents, hold_expires_at, idempotency_key, created_by, ship_to, quote_id)
    values (p_buyer_company_id, v_supplier_id, 0, 0, 0, v_hold_until, p_idempotency_key, p_user_id,
            p_ship_to, p_quote_id)
    returning id into v_order_id;
  exception when unique_violation then
    select id into v_order_id from orders where idempotency_key = p_idempotency_key;
    return v_order_id;
  end;

  -- Accept the quote. The lock means it can only ever become one order.
  if p_quote_id is not null then
    select * into v_quote from quotes where id = p_quote_id for update;
    if v_quote.status <> 'quoted' or v_quote.valid_until < now() then
      raise exception 'quote_not_available';
    end if;
    update quotes set status = 'accepted', order_id = v_order_id, updated_at = now() where id = p_quote_id;
  end if;

  -- One line per variant (duplicates added together), in a fixed order so locks never cross.
  for v_line in
    select i.variant_id, sum(i.quantity)::integer as quantity, v.min_order_qty
    from jsonb_to_recordset(v_items) as i(variant_id uuid, quantity integer)
    join product_variants v on v.id = i.variant_id
    group by i.variant_id, v.min_order_qty
    order by i.variant_id
  loop
    if p_quote_id is null and v_line.quantity < v_line.min_order_qty then
      raise exception 'below_minimum_order'
        using detail = json_build_object('variant_id', v_line.variant_id,
                                         'minimum', v_line.min_order_qty)::text;
    end if;

    -- LOCK this variant's stock rows. Anyone else buying it waits here until we commit.
    perform 1 from stock_levels
      where variant_id = v_line.variant_id
      order by warehouse_id
      for update;

    -- CHECK: is there enough across all warehouses?
    if coalesce((select sum(available) from stock_levels where variant_id = v_line.variant_id), 0)
       < v_line.quantity then
      raise exception 'insufficient_stock'
        using detail = json_build_object(
          'variant_id', v_line.variant_id,
          'requested', v_line.quantity,
          'available', coalesce((select sum(available) from stock_levels
                                 where variant_id = v_line.variant_id), 0))::text;
    end if;

    if p_quote_id is not null then
      v_price := v_quote.unit_price_cents;
      v_shipping := v_quote.shipping_cents;
    else
      v_price := unit_price_for(v_line.variant_id, v_line.quantity);
      v_shipping := v_shipping + shipping_for(v_line.variant_id, v_line.quantity);
    end if;
    v_subtotal := v_subtotal + v_price * v_line.quantity;

    -- HOLD: take from the fullest warehouse first.
    v_remaining := v_line.quantity;
    for v_stock in
      select warehouse_id, available from stock_levels
      where variant_id = v_line.variant_id and available > 0
      order by available desc, warehouse_id
    loop
      exit when v_remaining = 0;
      v_take := least(v_remaining, v_stock.available);

      update stock_levels
         set reserved = reserved + v_take, updated_at = now()
       where variant_id = v_line.variant_id and warehouse_id = v_stock.warehouse_id;

      insert into reservations (order_id, variant_id, warehouse_id, quantity, expires_at)
      values (v_order_id, v_line.variant_id, v_stock.warehouse_id, v_take, v_hold_until);

      insert into order_items (order_id, variant_id, warehouse_id, quantity,
                               unit_price_cents, line_total_cents)
      values (v_order_id, v_line.variant_id, v_stock.warehouse_id, v_take, v_price, v_price * v_take);

      insert into stock_movements (variant_id, warehouse_id, reserved_change, reason, order_id, actor_user_id)
      values (v_line.variant_id, v_stock.warehouse_id, v_take, 'hold', v_order_id, p_user_id);

      v_remaining := v_remaining - v_take;
    end loop;
  end loop;

  if p_expected_total_cents is not null and p_expected_total_cents <> v_subtotal + v_shipping then
    raise exception 'price_changed'
      using detail = json_build_object('total', v_subtotal + v_shipping)::text;
  end if;

  -- Buyer pays goods + shipping. Our fee is a share of the goods only and comes out of the
  -- supplier's side, so the supplier always gets the full shipping amount.
  v_fee := round(v_subtotal::numeric * v_settings.platform_fee_bps / 10000);
  update orders
     set subtotal_cents = v_subtotal, shipping_cents = v_shipping,
         platform_fee_cents = v_fee, total_cents = v_subtotal + v_shipping
   where id = v_order_id;

  return v_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Bank transfers (ACH) take days to clear. Keep the stock held while they do.
-- ---------------------------------------------------------------------------
create or replace function mark_payment_processing(p_order_id uuid)
returns order_status
language plpgsql security definer set search_path = public
as $$
declare v_status order_status;
begin
  update orders
     set payment_processing = true, hold_expires_at = now() + interval '10 days', updated_at = now()
   where id = p_order_id and status = 'pending_payment'
  returning status into v_status;
  if found then
    update reservations set expires_at = now() + interval '10 days'
     where order_id = p_order_id and status = 'active';
  else
    select status into v_status from orders where id = p_order_id;
  end if;
  return v_status;
end;
$$;

-- A declined card can be retried until the hold runs out; a bounced bank transfer can't.
create or replace function handle_failed_payment(p_order_id uuid, p_final boolean)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare v_processing boolean;
begin
  select payment_processing into v_processing from orders where id = p_order_id for update;
  if p_final or v_processing then
    return release_order_hold(p_order_id);
  end if;
  return false;
end;
$$;

-- ---------------------------------------------------------------------------
-- Shipping, problems, refunds
-- ---------------------------------------------------------------------------
drop function mark_shipped(uuid);
create function mark_shipped(
  p_order_id uuid,
  p_carrier text default null,
  p_tracking_number text default null,
  p_estimated_arrival date default null
) returns order_status
language plpgsql security definer set search_path = public
as $$
declare v_status order_status;
begin
  update orders set status = 'shipped', carrier = p_carrier, tracking_number = p_tracking_number,
                    estimated_arrival = p_estimated_arrival
   where id = p_order_id and status = 'paid'
  returning status into v_status;
  if not found then
    select status into v_status from orders where id = p_order_id;
  end if;
  return v_status;
end;
$$;

-- Shipped orders nobody complained about are confirmed automatically, auto_confirm_days
-- after the supplier's estimated arrival (30 days after shipping if there is no estimate).
create or replace function auto_confirm_deliveries()
returns integer
language plpgsql security definer set search_path = public
as $$
declare v_count integer;
begin
  update orders o set status = 'delivered'
    from platform_settings s
   where o.status = 'shipped'
     and coalesce(greatest(o.estimated_arrival::timestamptz, o.shipped_at), o.shipped_at + interval '30 days')
         + make_interval(days => s.auto_confirm_days) < now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Buyer says something is wrong: the money stays frozen until an admin decides.
create or replace function report_problem(p_order_id uuid, p_note text)
returns order_status
language plpgsql security definer set search_path = public
as $$
declare v_status order_status;
begin
  update orders set status = 'disputed', problem_note = p_note
   where id = p_order_id and status in ('paid', 'shipped')
  returning status into v_status;
  if not found then
    select status into v_status from orders where id = p_order_id;
  end if;
  return v_status;
end;
$$;

-- Admin sides with the supplier. Goes to "delivered" so the payout runs, or straight back
-- to "completed" if the supplier was already paid (never pay twice).
create or replace function resolve_problem_for_supplier(p_order_id uuid)
returns order_status
language plpgsql security definer set search_path = public
as $$
declare v_status order_status;
begin
  update orders o
     set status = case when exists (select 1 from ledger_entries l where l.order_id = o.id and l.kind = 'transfer')
                       then 'completed'::order_status else 'delivered'::order_status end
   where o.id = p_order_id and o.status = 'disputed'
  returning o.status into v_status;
  if not found then
    select status into v_status from orders where id = p_order_id;
  end if;
  return v_status;
end;
$$;

-- Lock an order for refunding BEFORE asking the payment provider, so it can't ship or pay
-- out at the same moment. Refuses if the supplier was already paid.
create or replace function start_refund(p_order_id uuid, p_restock boolean)
returns order_status
language plpgsql security definer set search_path = public
as $$
declare o orders;
begin
  select * into o from orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if o.status = 'refund_required' then
    return o.status;
  end if;
  if o.status not in ('paid', 'disputed')
     or exists (select 1 from ledger_entries where order_id = o.id and kind = 'transfer') then
    raise exception 'cannot_refund';
  end if;
  update orders set status = 'refund_required', refund_restock = p_restock where id = o.id;
  return 'refund_required';
end;
$$;

create or replace function record_refund(
  p_order_id uuid,
  p_refund_id text,
  p_amount_cents integer,
  p_restock boolean default false
) returns order_status
language plpgsql security definer set search_path = public
as $$
declare
  o orders;
  v_inserted integer;
  v_refunded integer;
  r record;
begin
  select * into o from orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;

  insert into ledger_entries (order_id, kind, amount_cents, currency, provider_ref)
  values (o.id, 'refund', -abs(p_amount_cents), o.currency, p_refund_id)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return o.status;  -- already recorded
  end if;

  -- 'refund_required' only restocks when the refund was started on a paid order
  -- (refund_restock). A late payment never took stock, so it must not add any.
  if p_restock and (o.status in ('paid', 'shipped', 'delivered', 'completed', 'disputed')
                    or (o.status = 'refund_required' and o.refund_restock)) then
    for r in
      select variant_id, warehouse_id, sum(quantity)::integer as quantity from order_items
      where order_id = o.id group by variant_id, warehouse_id
      order by variant_id, warehouse_id
    loop
      update stock_levels set on_hand = on_hand + r.quantity, updated_at = now()
       where variant_id = r.variant_id and warehouse_id = r.warehouse_id;
      insert into stock_movements (variant_id, warehouse_id, on_hand_change, reason, order_id)
      values (r.variant_id, r.warehouse_id, r.quantity, 'return', o.id);
    end loop;
  end if;

  select -coalesce(sum(amount_cents), 0) into v_refunded
    from ledger_entries where order_id = o.id and kind = 'refund';
  if v_refunded >= o.total_cents then
    update orders set status = 'refunded', updated_at = now() where id = o.id;
    return 'refunded';
  end if;
  return o.status;
end;
$$;

-- A chargeback can land between sending a payout and recording it. Always record the money.
create or replace function record_transfer(p_order_id uuid, p_transfer_id text, p_amount_cents integer)
returns order_status
language plpgsql security definer set search_path = public
as $$
declare o orders;
begin
  select * into o from orders where id = p_order_id for update;
  if o.status = 'completed' then
    return o.status;
  end if;
  if o.status not in ('delivered', 'disputed') then
    raise exception 'order_not_delivered';
  end if;
  insert into ledger_entries (order_id, kind, amount_cents, currency, provider_ref)
  values (o.id, 'transfer', -p_amount_cents, o.currency, p_transfer_id)
  on conflict do nothing;
  if o.status = 'delivered' then
    update orders set status = 'completed', updated_at = now() where id = o.id;
    return 'completed';
  end if;
  return o.status;
end;
$$;

-- ---------------------------------------------------------------------------
-- Companies and products
-- ---------------------------------------------------------------------------
-- New company with its first member as owner. Buyers can start right away; suppliers
-- stay hidden until an admin verifies them.
create or replace function create_company(p_user_id uuid, p_data jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_id uuid; v_kind company_kind := (p_data->>'kind')::company_kind;
begin
  perform pg_advisory_xact_lock(hashtext(p_user_id::text));
  select company_id into v_id from company_members where user_id = p_user_id limit 1;
  if found then
    return v_id;  -- double click
  end if;
  insert into companies (legal_name, display_name, kind, country, city, region, phone, website, tax_id, description)
  values (p_data->>'legal_name', p_data->>'display_name', v_kind, upper(p_data->>'country'),
          p_data->>'city', p_data->>'region', p_data->>'phone', p_data->>'website',
          p_data->>'tax_id', p_data->>'description')
  returning id into v_id;
  insert into company_members (company_id, user_id, role) values (v_id, p_user_id, 'owner');
  if v_kind <> 'buyer' then
    insert into warehouses (company_id, name) values (v_id, 'Main warehouse');
  end if;
  return v_id;
end;
$$;

-- Create or edit a product with its price, volume prices and shipping, all at once.
-- Stock is separate (adjust_stock) except for the opening count of a new product.
create or replace function save_product(p_company_id uuid, p_product_id uuid, p_data jsonb, p_user_id uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_product uuid; v_variant uuid; v_warehouse uuid; v_stock integer;
begin
  if p_product_id is null then
    insert into products (supplier_id, title) values (p_company_id, p_data->>'title') returning id into v_product;
    insert into product_variants (product_id, sku, title, unit_price_cents)
    values (v_product, p_data->>'sku', p_data->>'unit', (p_data->>'unit_price_cents')::integer)
    returning id into v_variant;
  else
    select id into v_product from products where id = p_product_id and supplier_id = p_company_id for update;
    if not found then
      raise exception 'product_not_found';
    end if;
    select id into v_variant from product_variants where product_id = v_product order by created_at limit 1;
  end if;

  update products set
    title = p_data->>'title', description = p_data->>'description', category = p_data->>'category',
    status = (p_data->>'status')::product_status, origin_country = upper(p_data->>'origin_country'),
    ships_from = p_data->>'ships_from', lead_time_days = (p_data->>'lead_time_days')::integer,
    image_url = coalesce(p_data->>'image_url', image_url), updated_at = now()
  where id = v_product;

  update product_variants set
    sku = p_data->>'sku', title = p_data->>'unit', unit_price_cents = (p_data->>'unit_price_cents')::integer,
    min_order_qty = (p_data->>'min_order_qty')::integer,
    shipping_base_cents = (p_data->>'shipping_base_cents')::integer,
    shipping_per_unit_cents = (p_data->>'shipping_per_unit_cents')::integer,
    free_shipping_min_qty = (p_data->>'free_shipping_min_qty')::integer
  where id = v_variant;

  delete from price_tiers where variant_id = v_variant;
  insert into price_tiers (variant_id, min_qty, unit_price_cents)
  select v_variant, t.min_qty, t.unit_price_cents
  from jsonb_to_recordset(coalesce(p_data->'tiers', '[]')) as t(min_qty integer, unit_price_cents integer);

  if p_product_id is null then
    select id into v_warehouse from warehouses where company_id = p_company_id order by created_at limit 1;
    if v_warehouse is null then
      insert into warehouses (company_id, name) values (p_company_id, 'Main warehouse') returning id into v_warehouse;
    end if;
    v_stock := coalesce((p_data->>'stock')::integer, 0);
    if v_stock > 0 then
      perform adjust_stock(v_variant, v_warehouse, v_stock, 'restock', p_user_id, 'Opening stock');
    else
      insert into stock_levels (variant_id, warehouse_id) values (v_variant, v_warehouse);
    end if;
  end if;
  return v_product;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who can read what. Every write goes through the server, which checks the user first.
-- ---------------------------------------------------------------------------
create or replace function is_live_supplier(p_company_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from companies
                 where id = p_company_id and verification = 'verified' and kind <> 'buyer');
$$;

-- Two companies can see each other's name once they share a paid order or a quote.
create or replace function does_business_with_me(p_company_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from orders o where o.paid_at is not null
                 and ((o.buyer_company_id = p_company_id and is_member(o.supplier_company_id))
                   or (o.supplier_company_id = p_company_id and is_member(o.buyer_company_id))))
      or exists (select 1 from quotes q
                 where (q.buyer_company_id = p_company_id and is_member(q.supplier_company_id))
                    or (q.supplier_company_id = p_company_id and is_member(q.buyer_company_id)));
$$;

drop policy "public supplier profiles and own company" on companies;
create policy "live suppliers, own company and trading partners" on companies for select
  using ((verification = 'verified' and kind <> 'buyer') or is_member(id) or does_business_with_me(id));

drop policy "read active or own products" on products;
drop policy "suppliers manage own products" on products;
create policy "read live or own products" on products for select
  using ((status = 'active' and is_live_supplier(supplier_id)) or is_member(supplier_id));

drop policy "read variants of visible products" on product_variants;
drop policy "suppliers manage own variants" on product_variants;
-- The inner query is itself filtered by the products policy above.
create policy "read variants of visible products" on product_variants for select
  using (exists (select 1 from products p where p.id = product_id));

drop policy "read tiers of visible variants" on price_tiers;
drop policy "suppliers manage own tiers" on price_tiers;
create policy "read tiers of visible variants" on price_tiers for select
  using (exists (select 1 from product_variants v where v.id = variant_id));

drop policy "suppliers manage own warehouses" on warehouses;

drop policy "read stock levels" on stock_levels;
create policy "read stock of visible variants" on stock_levels for select
  using (exists (select 1 from product_variants v where v.id = variant_id));

-- Suppliers only see an order (and the buyer's address) once it is paid.
drop policy "parties see their orders" on orders;
create policy "parties see their orders" on orders for select
  using (is_member(buyer_company_id) or (paid_at is not null and is_member(supplier_company_id)));
drop policy "parties see their order items" on order_items;
create policy "parties see their order items" on order_items for select
  using (exists (select 1 from orders o where o.id = order_id));

alter table quotes enable row level security;
alter table messages enable row level security;
alter table reviews enable row level security;
alter table platform_admins enable row level security;  -- no policies: server only

create policy "parties see their quotes" on quotes for select
  using (is_member(buyer_company_id) or is_member(supplier_company_id));
create policy "parties read messages" on messages for select
  using (exists (select 1 from orders o where o.id = order_id) or exists (select 1 from quotes q where q.id = quote_id));
create policy "reviews are public" on reviews for select using (true);

-- Explicit permissions, so nothing depends on a host's defaults.
do $$
declare t text; f text;
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then return; end if;

  revoke all on all tables in schema public from anon, authenticated;
  grant all on all tables in schema public to service_role;
  grant usage, select on all sequences in schema public to service_role;

  foreach t in array array['products', 'product_variants', 'price_tiers', 'stock_levels', 'reviews'] loop
    execute format('grant select on %I to anon, authenticated', t);
  end loop;
  foreach t in array array['company_members', 'warehouses', 'stock_movements', 'orders', 'order_items', 'quotes', 'messages'] loop
    execute format('grant select on %I to authenticated', t);
  end loop;
  grant select (id, display_name, kind, country, city, region, description, verification, payouts_enabled, is_sample, created_at)
    on companies to anon, authenticated;

  foreach f in array array[
    'place_order(uuid, jsonb, text, uuid, jsonb, uuid, integer)',
    'mark_payment_processing(uuid)',
    'handle_failed_payment(uuid, boolean)',
    'mark_shipped(uuid, text, text, date)',
    'auto_confirm_deliveries()',
    'report_problem(uuid, text)',
    'resolve_problem_for_supplier(uuid)',
    'start_refund(uuid, boolean)',
    'record_refund(uuid, text, integer, boolean)',
    'record_transfer(uuid, text, integer)',
    'supplier_share_cents(uuid)',
    'create_company(uuid, jsonb)',
    'save_product(uuid, uuid, jsonb, uuid)',
    'is_platform_admin(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;

-- Product photos: public to view, uploaded only by the server.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('product-images', 'product-images', true, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
  end if;
end;
$$;
