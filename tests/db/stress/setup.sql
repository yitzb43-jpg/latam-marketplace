-- Stress-test data and helpers (test database only).
-- 200 products from 10 suppliers, each stocked in 2 warehouses; 50 buyer companies.
create schema stress;

insert into companies (id, legal_name, display_name, verification, kind)
select ('a0000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'Supplier ' || g, 'Supplier ' || g, 'verified', 'supplier'
from generate_series(1, 10) g;
insert into companies (id, legal_name, display_name, kind)
select ('b0000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'Buyer ' || g, 'Buyer ' || g, 'buyer'
from generate_series(1, 50) g;

insert into warehouses (id, company_id, name)
select ('c0000000-0000-0000-' || lpad(s::text, 4, '0') || '-' || lpad(w::text, 12, '0'))::uuid,
       ('a0000000-0000-0000-0000-' || lpad(s::text, 12, '0'))::uuid, 'WH ' || w
from generate_series(1, 10) s, generate_series(1, 2) w;

insert into products (id, supplier_id, title, status)
select ('d0000000-0000-0000-0000-' || lpad(p::text, 12, '0'))::uuid,
       ('a0000000-0000-0000-0000-' || lpad(((p - 1) % 10 + 1)::text, 12, '0'))::uuid, 'Product ' || p, 'active'
from generate_series(1, 200) p;

insert into product_variants (id, product_id, sku, title, unit_price_cents)
select ('e0000000-0000-0000-0000-' || lpad(p::text, 12, '0'))::uuid,
       ('d0000000-0000-0000-0000-' || lpad(p::text, 12, '0'))::uuid, 'SKU-' || p, 'Default', 1000 + p * 37
from generate_series(1, 200) p;
insert into price_tiers (variant_id, min_qty, unit_price_cents)
select id, 4, unit_price_cents - 100 from product_variants where sku like 'SKU-%';

-- Low stock on purpose (10 per warehouse) so buyers fight over it constantly.
select adjust_stock(v.id, w.id, 10, 'restock')
from product_variants v
join products p on p.id = v.product_id
join warehouses w on w.company_id = p.supplier_id
where v.sku like 'SKU-%';

-- Each wrapper catches ONLY expected business outcomes. Anything else (deadlock,
-- constraint violation, bug) is NOT caught and is counted as a failure by the runner.
create table stress.outcomes (kind text primary key, n bigint not null default 0);

create function stress.count(p_kind text) returns void language sql as $$
  insert into stress.outcomes values (p_kind, 1)
  on conflict (kind) do update set n = stress.outcomes.n + 1;
$$;

-- A buyer checks out 1 to 3 products from one supplier, 1 to 6 of each.
create function stress.checkout() returns void language plpgsql as $$
declare
  v_supplier int := 1 + floor(random() * 10);
  v_items jsonb;
begin
  select jsonb_agg(jsonb_build_object('variant_id', v.id, 'quantity', 1 + floor(random() * 6)::int))
    into v_items
  from (
    select v.id from product_variants v join products p on p.id = v.product_id
    where p.supplier_id = ('a0000000-0000-0000-0000-' || lpad(v_supplier::text, 12, '0'))::uuid
    order by random() limit 1 + floor(random() * 3)::int
  ) v;
  perform place_order(('b0000000-0000-0000-0000-' || lpad((1 + floor(random() * 50))::int::text, 12, '0'))::uuid,
                      v_items, gen_random_uuid()::text);
  perform stress.count('checkout_ok');
exception when raise_exception then
  if sqlerrm in ('insufficient_stock', 'below_minimum_order') then
    perform stress.count('checkout_' || sqlerrm);
  else
    raise;
  end if;
end;
$$;

-- Stripe says "paid" for a random waiting order (sometimes the same event twice).
create function stress.pay() returns void language plpgsql as $$
declare o orders;
begin
  select * into o from orders where status = 'pending_payment' order by random() limit 1;
  if not found then return; end if;
  perform confirm_payment(o.id, 'pi_' || o.id, o.total_cents);
  if random() < 0.3 then
    perform confirm_payment(o.id, 'pi_' || o.id, o.total_cents);  -- duplicate webhook
    perform stress.count('duplicate_webhook');
  end if;
  perform stress.count('paid');
end;
$$;

-- A payment fails.
create function stress.fail_payment() returns void language plpgsql as $$
declare v_id uuid;
begin
  select id into v_id from orders where status = 'pending_payment' order by random() limit 1;
  if v_id is null then return; end if;
  perform release_order_hold(v_id);
  perform stress.count('payment_failed');
end;
$$;

-- Time passes: some holds expire and the cleanup job runs.
create function stress.expire() returns void language plpgsql as $$
begin
  -- Simulates the clock moving past a few holds (in real life time does this, not an UPDATE).
  update orders set hold_expires_at = now() - interval '1 second'
   where id in (select id from orders where status = 'pending_payment'
                order by id limit 3 for update skip locked);
  perform release_expired_holds();
  perform stress.count('cleanup_run');
end;
$$;

-- A paid order is refunded and the goods go back on the shelf.
create function stress.refund() returns void language plpgsql as $$
declare o orders;
begin
  select * into o from orders where status in ('paid', 'shipped') order by random() limit 1;
  if not found then return; end if;
  perform record_refund(o.id, 're_' || o.id, o.total_cents, true);
  perform stress.count('refunded');
end;
$$;

-- Ship, deliver and pay out a random paid order.
create function stress.fulfil() returns void language plpgsql as $$
declare o orders;
begin
  select * into o from orders where status = 'paid' order by random() limit 1;
  if not found then return; end if;
  perform mark_shipped(o.id);
  if mark_delivered(o.id) = 'delivered' then
    perform record_transfer(o.id, 'tr_' || o.id, supplier_share_cents(o.id));
    perform stress.count('paid_out');
  end if;
end;
$$;

-- Supplier restocks or corrects a count (a correction may be refused if it would go
-- below what buyers are holding: that refusal is expected).
create function stress.restock() returns void language plpgsql as $$
declare s stock_levels; v_change int := floor(random() * 12)::int - 3;
begin
  select * into s from stock_levels order by random() limit 1;
  begin
    perform adjust_stock(s.variant_id, s.warehouse_id, v_change,
                         case when v_change >= 0 then 'restock' else 'count_adjustment' end::stock_reason);
    perform stress.count('restock_ok');
  exception when check_violation then
    perform stress.count('restock_refused_would_go_negative');
  end;
end;
$$;
