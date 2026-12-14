-- The "wrapped transactions": every change to stock or order status goes through one of
-- these functions. Each function call runs as ONE database transaction, so it is saved
-- all together or not at all.
--
-- Lock order rule (prevents deadlocks): always lock the order row first, then stock rows
-- sorted by (variant_id, warehouse_id).
--
-- These functions are only callable by the server (service_role), never directly from a
-- browser. The server checks who the user is before calling them.

-- Price for a quantity, using the best volume tier the quantity qualifies for.
create or replace function unit_price_for(p_variant_id uuid, p_qty integer)
returns integer
language sql stable
set search_path = public
as $$
  select coalesce(
    (select t.unit_price_cents from price_tiers t
      where t.variant_id = p_variant_id and t.min_qty <= p_qty
      order by t.min_qty desc limit 1),
    (select v.unit_price_cents from product_variants v where v.id = p_variant_id)
  );
$$;

-- ---------------------------------------------------------------------------
-- Checkout: lock, check, hold, create the order. All or nothing.
-- p_items: [{"variant_id": "...", "quantity": 3}, ...] all from the same supplier.
-- Raises 'insufficient_stock' (with details) if anything is short; nothing is saved then.
-- ---------------------------------------------------------------------------
create or replace function place_order(
  p_buyer_company_id uuid,
  p_items jsonb,
  p_idempotency_key text,
  p_user_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_supplier_id uuid;
  v_settings platform_settings;
  v_hold_until timestamptz;
  v_line record;
  v_stock record;
  v_remaining integer;
  v_take integer;
  v_price integer;
  v_subtotal integer := 0;
  v_fee integer;
begin
  if p_idempotency_key is null or length(p_idempotency_key) < 8 then
    raise exception 'idempotency_key_required';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_order';
  end if;

  -- Same request again (double click, network retry)? Return the order we already made.
  select id into v_order_id from orders where idempotency_key = p_idempotency_key;
  if found then
    return v_order_id;
  end if;

  select * into v_settings from platform_settings;
  v_hold_until := now() + make_interval(mins => v_settings.hold_minutes);

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as i(variant_id uuid, quantity integer)
    left join product_variants v on v.id = i.variant_id
    left join products p on p.id = v.product_id
    where v.id is null or not v.active or p.status <> 'active'
       or i.quantity is null or i.quantity <= 0
  ) then
    raise exception 'invalid_items';
  end if;

  -- Every item must be an active variant of an active product from ONE supplier.
  select min(p.supplier_id::text)::uuid, count(distinct p.supplier_id)
    into v_supplier_id, v_take
  from jsonb_to_recordset(p_items) as i(variant_id uuid, quantity integer)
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
                        total_cents, hold_expires_at, idempotency_key, created_by)
    values (p_buyer_company_id, v_supplier_id, 0, 0, 0, v_hold_until, p_idempotency_key, p_user_id)
    returning id into v_order_id;
  exception when unique_violation then
    select id into v_order_id from orders where idempotency_key = p_idempotency_key;
    return v_order_id;
  end;

  -- One line per variant (duplicates added together), in a fixed order so locks never cross.
  for v_line in
    select i.variant_id, sum(i.quantity)::integer as quantity, v.min_order_qty
    from jsonb_to_recordset(p_items) as i(variant_id uuid, quantity integer)
    join product_variants v on v.id = i.variant_id
    group by i.variant_id, v.min_order_qty
    order by i.variant_id
  loop
    if v_line.quantity < v_line.min_order_qty then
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

    v_price := unit_price_for(v_line.variant_id, v_line.quantity);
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

  -- Buyer pays the subtotal; our fee comes out of the supplier's share.
  v_fee := round(v_subtotal::numeric * v_settings.platform_fee_bps / 10000);
  update orders
     set subtotal_cents = v_subtotal, platform_fee_cents = v_fee, total_cents = v_subtotal
   where id = v_order_id;

  return v_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Release an unpaid order's hold (payment failed, buyer cancelled, or time ran out).
-- Returns true if something was released.
-- ---------------------------------------------------------------------------
create or replace function release_order_hold(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status order_status;
  r record;
begin
  select status into v_status from orders where id = p_order_id for update;
  if v_status is distinct from 'pending_payment' then
    return false;
  end if;

  for r in
    select id, variant_id, warehouse_id, quantity from reservations
    where order_id = p_order_id and status = 'active'
    order by variant_id, warehouse_id
  loop
    update stock_levels set reserved = reserved - r.quantity, updated_at = now()
     where variant_id = r.variant_id and warehouse_id = r.warehouse_id;
    insert into stock_movements (variant_id, warehouse_id, reserved_change, reason, order_id)
    values (r.variant_id, r.warehouse_id, -r.quantity, 'hold_released', p_order_id);
    update reservations set status = 'released' where id = r.id;
  end loop;

  update orders set status = 'cancelled', updated_at = now() where id = p_order_id;
  return true;
end;
$$;

-- Runs every minute (see the scheduling migration). Releases a batch of expired holds.
-- To never deadlock with checkouts and payments running at the same moment, it takes its
-- locks in the same order they do: first the orders (skipping any another process is
-- already handling), then ALL the stock rows involved, sorted, in one statement.
create or replace function release_expired_holds()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
  v_id uuid;
  v_count integer := 0;
begin
  select array_agg(id order by id) into v_ids from (
    select id from orders
    where status = 'pending_payment' and hold_expires_at < now()
    order by id
    limit 500
    for update skip locked
  ) batch;
  if v_ids is null then
    return 0;
  end if;

  perform 1 from stock_levels s
  where (s.variant_id, s.warehouse_id) in (
    select r.variant_id, r.warehouse_id from reservations r
    where r.order_id = any (v_ids) and r.status = 'active')
  order by s.variant_id, s.warehouse_id
  for update;

  foreach v_id in array v_ids loop
    if release_order_hold(v_id) then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- The payment provider says the buyer paid. Turn the hold into a sale. Safe to call twice.
-- Returns the order's status afterwards. 'refund_required' means the money arrived
-- after the hold had already expired, so the server must refund it.
-- ---------------------------------------------------------------------------
create or replace function confirm_payment(
  p_order_id uuid,
  p_provider_payment_id text,
  p_amount_cents integer,
  p_currency text default 'usd'
) returns order_status
language plpgsql
security definer
set search_path = public
as $$
declare
  o orders;
  r record;
begin
  select * into o from orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if o.provider_payment_id is not null and o.provider_payment_id <> p_provider_payment_id then
    raise exception 'payment_id_mismatch';
  end if;
  if p_amount_cents <> o.total_cents or lower(p_currency) <> o.currency then
    raise exception 'amount_mismatch'
      using detail = json_build_object('expected', o.total_cents, 'received', p_amount_cents)::text;
  end if;

  -- Already handled (providers sometimes send the same event twice).
  if o.status not in ('pending_payment', 'cancelled') then
    return o.status;
  end if;

  insert into ledger_entries (order_id, kind, amount_cents, currency, provider_ref)
  values (o.id, 'charge', p_amount_cents, o.currency, p_provider_payment_id)
  on conflict do nothing;

  if o.status = 'cancelled' then
    update orders set status = 'refund_required', provider_payment_id = p_provider_payment_id,
                      updated_at = now()
     where id = o.id;
    return 'refund_required';
  end if;

  for r in
    select id, variant_id, warehouse_id, quantity from reservations
    where order_id = o.id and status = 'active'
    order by variant_id, warehouse_id
  loop
    update stock_levels
       set on_hand = on_hand - r.quantity, reserved = reserved - r.quantity, updated_at = now()
     where variant_id = r.variant_id and warehouse_id = r.warehouse_id;
    insert into stock_movements (variant_id, warehouse_id, on_hand_change, reserved_change, reason, order_id)
    values (r.variant_id, r.warehouse_id, -r.quantity, -r.quantity, 'sale', o.id);
    update reservations set status = 'converted' where id = r.id;
  end loop;

  insert into ledger_entries (order_id, kind, amount_cents, currency, provider_ref)
  values (o.id, 'platform_fee', o.platform_fee_cents, o.currency, p_provider_payment_id)
  on conflict do nothing;

  update orders set status = 'paid', provider_payment_id = p_provider_payment_id,
                    hold_expires_at = null, updated_at = now()
   where id = o.id;
  return 'paid';
end;
$$;

-- ---------------------------------------------------------------------------
-- Shipping and delivery
-- ---------------------------------------------------------------------------
create or replace function mark_shipped(p_order_id uuid)
returns order_status
language plpgsql security definer set search_path = public
as $$
declare v_status order_status;
begin
  update orders set status = 'shipped', updated_at = now()
   where id = p_order_id and status = 'paid'
  returning status into v_status;
  if not found then
    select status into v_status from orders where id = p_order_id;
  end if;
  return v_status;
end;
$$;

create or replace function mark_delivered(p_order_id uuid)
returns order_status
language plpgsql security definer set search_path = public
as $$
declare v_status order_status;
begin
  update orders set status = 'delivered', updated_at = now()
   where id = p_order_id and status in ('paid', 'shipped')
  returning status into v_status;
  if not found then
    select status into v_status from orders where id = p_order_id;
  end if;
  return v_status;
end;
$$;

-- What the supplier gets for an order: total minus our fee minus anything refunded.
create or replace function supplier_share_cents(p_order_id uuid)
returns integer
language sql stable set search_path = public
as $$
  select o.total_cents - o.platform_fee_cents
         + coalesce((select sum(amount_cents) from ledger_entries
                     where order_id = o.id and kind = 'refund'), 0)
  from orders o where o.id = p_order_id;
$$;

-- The server created a transfer to the supplier; record it and close the order.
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
  if o.status <> 'delivered' then
    raise exception 'order_not_delivered';
  end if;
  insert into ledger_entries (order_id, kind, amount_cents, currency, provider_ref)
  values (o.id, 'transfer', -p_amount_cents, o.currency, p_transfer_id)
  on conflict do nothing;
  update orders set status = 'completed', updated_at = now() where id = o.id;
  return 'completed';
end;
$$;

-- ---------------------------------------------------------------------------
-- Refunds. Safe to call twice for the same refund.
-- p_restock: put the items back on the shelf (only for a full refund of returned goods).
-- ---------------------------------------------------------------------------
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

  if p_restock and o.status in ('paid', 'shipped', 'delivered', 'completed', 'disputed') then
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

-- ---------------------------------------------------------------------------
-- Supplier changes stock by hand (new delivery arrived, or a recount).
-- p_change is + or -. Refuses to go below what's already held for buyers.
-- ---------------------------------------------------------------------------
create or replace function adjust_stock(
  p_variant_id uuid,
  p_warehouse_id uuid,
  p_change integer,
  p_reason stock_reason,
  p_user_id uuid default null,
  p_note text default null
) returns integer
language plpgsql security definer set search_path = public
as $$
declare v_on_hand integer;
begin
  if p_reason not in ('restock', 'count_adjustment') then
    raise exception 'invalid_reason';
  end if;

  insert into stock_levels (variant_id, warehouse_id) values (p_variant_id, p_warehouse_id)
  on conflict do nothing;

  -- The CHECK rules on stock_levels reject this if it would go negative or below reserved.
  update stock_levels set on_hand = on_hand + p_change, updated_at = now()
   where variant_id = p_variant_id and warehouse_id = p_warehouse_id
  returning on_hand into v_on_hand;

  insert into stock_movements (variant_id, warehouse_id, on_hand_change, reason, actor_user_id, note)
  values (p_variant_id, p_warehouse_id, p_change, p_reason, p_user_id, p_note);
  return v_on_hand;
end;
$$;

-- Only the server may call these.
do $$
declare f text;
begin
  foreach f in array array[
    'place_order(uuid, jsonb, text, uuid)',
    'release_order_hold(uuid)',
    'release_expired_holds()',
    'confirm_payment(uuid, text, integer, text)',
    'mark_shipped(uuid)',
    'mark_delivered(uuid)',
    'record_transfer(uuid, text, integer)',
    'record_refund(uuid, text, integer, boolean)',
    'adjust_stock(uuid, uuid, integer, stock_reason, uuid, text)'
  ] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon, authenticated', f);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end;
$$;
