-- After the storm: every one of these must return 0 problems.
\set ON_ERROR_STOP on
create temp table problems (check_name text, problem_count bigint);

-- 1. Held stock equals the sum of active holds, for every shelf.
insert into problems select 'reserved matches active holds', count(*) from stock_levels s
where s.reserved <> coalesce((select sum(quantity) from reservations r
  where r.variant_id = s.variant_id and r.warehouse_id = s.warehouse_id and r.status = 'active'), 0);

-- 2. Stock on the shelf equals the full history of changes (nothing appears or vanishes).
insert into problems select 'on_hand matches stock history', count(*) from stock_levels s
where s.on_hand <> (select coalesce(sum(on_hand_change), 0) from stock_movements m
  where m.variant_id = s.variant_id and m.warehouse_id = s.warehouse_id)
   or s.reserved <> (select coalesce(sum(reserved_change), 0) from stock_movements m
  where m.variant_id = s.variant_id and m.warehouse_id = s.warehouse_id);

-- 3. Never negative, never more held than exists.
insert into problems select 'negative or over-held stock', count(*) from stock_levels
where on_hand < 0 or reserved < 0 or reserved > on_hand;

-- 4. Units sold never exceed units ever stocked.
insert into problems select 'sold more than stocked', count(*) from (
  select variant_id, warehouse_id,
         sum(on_hand_change) filter (where reason in ('restock', 'count_adjustment', 'return')) as added,
         -sum(on_hand_change) filter (where reason = 'sale') as sold
  from stock_movements group by variant_id, warehouse_id) x
where coalesce(sold, 0) > coalesce(added, 0);

-- 5. Order totals equal their lines, and fees are 8%.
insert into problems select 'order total matches its lines', count(*) from orders o
where o.subtotal_cents <> (select sum(line_total_cents) from order_items i where i.order_id = o.id)
   or o.platform_fee_cents <> round(o.subtotal_cents * 800 / 10000.0);

-- 6. Waiting orders hold exactly what they ordered; finished/cancelled orders hold nothing.
insert into problems select 'pending orders hold exactly their items', count(*) from orders o
where o.status = 'pending_payment'
  and (select coalesce(sum(quantity), 0) from reservations r where r.order_id = o.id and r.status = 'active')
   <> (select sum(quantity) from order_items i where i.order_id = o.id);
insert into problems select 'closed orders hold nothing', count(*) from orders o
where o.status <> 'pending_payment'
  and exists (select 1 from reservations r where r.order_id = o.id and r.status = 'active');

-- 7. Money: every paid-type order has exactly one charge equal to its total;
--    cancelled orders were never charged; completed orders paid the supplier total minus fee.
insert into problems select 'paid orders charged exactly once, for the total', count(*) from orders o
where o.status in ('paid', 'shipped', 'delivered', 'completed', 'refunded')
  and (select count(*) || ':' || coalesce(sum(amount_cents), 0) from ledger_entries l
       where l.order_id = o.id and l.kind = 'charge') <> '1:' || o.total_cents;
insert into problems select 'cancelled orders never charged', count(*) from orders o
where o.status = 'cancelled' and exists (select 1 from ledger_entries l where l.order_id = o.id);
insert into problems select 'payouts = total minus fee', count(*) from orders o
where o.status = 'completed'
  and (select -sum(amount_cents) from ledger_entries l where l.order_id = o.id and l.kind = 'transfer')
      <> o.total_cents - o.platform_fee_cents;
insert into problems select 'refunds never exceed the charge', count(*) from orders o
where (select -coalesce(sum(amount_cents), 0) from ledger_entries l where l.order_id = o.id and l.kind = 'refund')
      > o.total_cents;

-- 8. Sold units match paid orders' lines (minus returns).
insert into problems select 'sales history matches paid orders', count(*) from (
  select i.variant_id, i.warehouse_id, sum(i.quantity) as q from order_items i join orders o on o.id = i.order_id
  where o.status not in ('pending_payment', 'cancelled', 'refund_required')
  group by 1, 2) paid
full join (
  select variant_id, warehouse_id, -sum(on_hand_change) as q from stock_movements
  where reason = 'sale' group by 1, 2) sold using (variant_id, warehouse_id)
where coalesce(paid.q, 0) <> coalesce(sold.q, 0);

select check_name, problem_count from problems order by check_name;
select case when sum(problem_count) = 0 then 'ALL INVARIANTS HOLD' else 'INVARIANT FAILURES: ' || sum(problem_count) end as result
from problems;
select kind as outcome, n from stress.outcomes order by kind;
select status, count(*) as orders from orders group by status order by status;
select sum(on_hand) as units_on_shelves, sum(reserved) as units_held from stock_levels;
