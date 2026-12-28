-- Behaviour tests. Each block raises an exception (and the run stops) if something is wrong.
\set ON_ERROR_STOP on
\set V '''30000000-0000-0000-0000-000000000001'''
\set A '''10000000-0000-0000-0000-00000000000a'''

-- 1. Volume price, fee and holds across two warehouses.
do $$
declare o uuid; r orders;
begin
  o := place_order('10000000-0000-0000-0000-00000000000a',
                   '[{"variant_id":"30000000-0000-0000-0000-000000000001","quantity":10}]', 'key-test-0001');
  select * into r from orders where id = o;
  assert r.subtotal_cents = 45000, 'volume tier price should apply: ' || r.subtotal_cents;
  assert r.platform_fee_cents = 3600, '8% fee expected: ' || r.platform_fee_cents;
  assert (select sum(reserved) from stock_levels) = 10, 'should hold 10';
  assert (select count(*) from order_items where order_id = o) = 2, 'should split over 2 warehouses';
  -- Same idempotency key returns the same order, holds nothing more.
  assert place_order('10000000-0000-0000-0000-00000000000a',
                     '[{"variant_id":"30000000-0000-0000-0000-000000000001","quantity":10}]', 'key-test-0001') = o,
         'idempotent retry must return the same order';
  assert (select sum(reserved) from stock_levels) = 10, 'retry must not hold more';
end $$;

-- 2. Asking for more than is available fails and saves nothing.
do $$
declare n_orders int := (select count(*) from orders);
begin
  begin
    perform place_order('10000000-0000-0000-0000-00000000000b',
                        '[{"variant_id":"30000000-0000-0000-0000-000000000001","quantity":3}]', 'key-test-0002');
    raise exception 'expected insufficient_stock';
  exception when others then
    assert sqlerrm = 'insufficient_stock', 'wrong error: ' || sqlerrm;
  end;
  assert (select count(*) from orders) = n_orders, 'no order should be saved';
  assert (select sum(reserved) from stock_levels) = 10, 'no extra hold';
end $$;

-- 3. Payment confirmed: hold becomes sale. Second webhook delivery is harmless.
do $$
declare o uuid := (select id from orders where idempotency_key = 'key-test-0001');
begin
  assert confirm_payment(o, 'pi_test_1', 45000) = 'paid';
  assert confirm_payment(o, 'pi_test_1', 45000) = 'paid', 'repeat must be a no-op';
  assert (select sum(on_hand) from stock_levels) = 2, 'on hand should drop to 2';
  assert (select sum(reserved) from stock_levels) = 0, 'nothing held';
  assert (select count(*) from ledger_entries where order_id = o and kind = 'charge') = 1, 'one charge only';
  begin
    perform confirm_payment(o, 'pi_test_1', 1);
    raise exception 'expected amount_mismatch';
  exception when others then
    assert sqlerrm = 'amount_mismatch', 'wrong error: ' || sqlerrm;
  end;
end $$;

-- 4. Expired hold is released; a late payment is flagged for refund.
do $$
declare o uuid;
begin
  o := place_order('10000000-0000-0000-0000-00000000000b',
                   '[{"variant_id":"30000000-0000-0000-0000-000000000001","quantity":2}]', 'key-test-0003');
  assert (select sum(available) from stock_levels) = 0, 'last 2 held';
  update orders set hold_expires_at = now() - interval '1 minute' where id = o;
  assert release_expired_holds() = 1, 'one hold should expire';
  assert (select sum(available) from stock_levels) = 2, 'stock back on sale';
  assert confirm_payment(o, 'pi_test_late', 10000) = 'refund_required', 'late payment must be refunded';
  assert (select sum(available) from stock_levels) = 2, 'late payment must not take stock';
end $$;

-- 5. Delivery, payout, and refund with restock.
do $$
declare o uuid := (select id from orders where idempotency_key = 'key-test-0001');
begin
  assert mark_shipped(o) = 'shipped';
  assert mark_delivered(o) = 'delivered';
  assert supplier_share_cents(o) = 41400, 'supplier gets total minus fee: ' || supplier_share_cents(o);
  assert record_transfer(o, 'tr_test_1', 41400) = 'completed';
  assert record_transfer(o, 'tr_test_1', 41400) = 'completed', 'repeat transfer is a no-op';
  assert record_refund(o, 're_test_1', 45000, true) = 'refunded';
  assert record_refund(o, 're_test_1', 45000, true) = 'refunded', 'repeat refund is a no-op';
  assert (select sum(on_hand) from stock_levels) = 12, 'returned stock is back: ' || (select sum(on_hand) from stock_levels);
end $$;

-- 6. The database refuses negative stock even if code tries.
do $$
begin
  begin
    update stock_levels set reserved = on_hand + 1;
    raise exception 'expected check violation';
  exception when check_violation then null;
  end;
  begin
    perform adjust_stock('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', -100, 'count_adjustment');
    raise exception 'expected check violation';
  exception when check_violation then null;
  end;
end $$;

-- 7. Browser rules: a buyer sees only their own orders and never the ledger.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$
begin
  assert (select count(*) from orders) = 1, 'buyer B sees only their order: ' || (select count(*) from orders);
  begin
    perform 1 from ledger_entries;
    raise exception 'ledger should be hidden';
  exception when insufficient_privilege then null;
  end;
  begin
    perform tax_id from companies limit 1;
    raise exception 'tax_id should be hidden';
  exception when insufficient_privilege then null;
  end;
  begin
    perform place_order('10000000-0000-0000-0000-00000000000b', '[]', 'key-test-browser');
    raise exception 'browser must not call place_order';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 8. Marketplace features: shipping, quotes, bank transfers, problems, refunds.
insert into platform_admins values ('supplier@example.com');
do $$
declare
  o uuid; q uuid; o2 uuid; before int; r orders;
  buyer uuid := '10000000-0000-0000-0000-00000000000a';
  supplier uuid := '10000000-0000-0000-0000-00000000000c';
  v uuid := '30000000-0000-0000-0000-000000000001';
  one jsonb := '[{"variant_id":"30000000-0000-0000-0000-000000000001","quantity":1}]';
begin
  -- Shipping is added to the total; the fee is taken on goods only.
  update product_variants set shipping_base_cents = 1200, shipping_per_unit_cents = 150, free_shipping_min_qty = 5 where id = v;
  o := place_order(buyer, one, 'key-ship-0001', null, '{"zip":"33101"}', null, 6350);
  select * into r from orders where id = o;
  assert r.total_cents = 6350 and r.shipping_cents = 1350 and r.platform_fee_cents = 400, 'shipping total wrong';
  assert shipping_for(v, 5) = 0, 'free shipping from 5';
  -- The buyer never pays a total they weren't shown.
  begin
    perform place_order(buyer, one, 'key-ship-0002', null, null, null, 6349);
    raise exception 'expected price_changed';
  exception when others then assert sqlerrm = 'price_changed', 'wrong error: ' || sqlerrm; end;

  -- Declined card: hold stays. Bank transfer: hold is extended, and a bounce releases it.
  assert handle_failed_payment(o, false) = false;
  assert mark_payment_processing(o) = 'pending_payment';
  assert (select hold_expires_at from orders where id = o) > now() + interval '9 days';
  assert handle_failed_payment(o, false) = true;
  assert (select status from orders where id = o) = 'cancelled';
  assert (select sum(reserved) from stock_levels) = 0;

  -- A quote becomes one order at the offered price, comes back if unpaid, and can't be used twice.
  insert into quotes (buyer_company_id, supplier_company_id, variant_id, quantity, status, unit_price_cents, shipping_cents, valid_until)
  values (buyer, supplier, v, 3, 'quoted', 4000, 500, now() + interval '1 day') returning id into q;
  begin
    perform place_order('10000000-0000-0000-0000-00000000000b', null, 'key-quote-000', null, null, q);
    raise exception 'expected quote_not_found';
  exception when others then assert sqlerrm = 'quote_not_found', 'wrong error: ' || sqlerrm; end;
  o := place_order(buyer, null, 'key-quote-001', null, null, q);
  assert (select total_cents from orders where id = o) = 12500, 'quote price';
  assert release_order_hold(o);
  assert (select status from quotes where id = q) = 'quoted', 'quote is usable again';
  o := place_order(buyer, null, 'key-quote-002', null, null, q);
  begin
    perform place_order(buyer, null, 'key-quote-003', null, null, q);
    raise exception 'expected quote_not_available';
  exception when others then assert sqlerrm = 'quote_not_available', 'wrong error: ' || sqlerrm; end;

  -- Problem reported: no payout. Refund restocks exactly once.
  before := (select sum(on_hand) from stock_levels);
  perform confirm_payment(o, 'pi_q', 12500);
  assert (select paid_at from orders where id = o) is not null;
  assert report_problem(o, 'broken') = 'disputed';
  assert mark_delivered(o) = 'disputed', 'disputed orders cannot be delivered';
  assert start_refund(o, true) = 'refund_required';
  assert mark_shipped(o) = 'refund_required';
  assert record_refund(o, 're_q', 12500, true) = 'refunded';
  assert record_refund(o, 're_q', 12500, true) = 'refunded';
  assert (select sum(on_hand) from stock_levels) = before, 'restocked once';

  -- Auto-confirm waits for the estimated arrival, and a paid-out order can't be refunded or paid twice.
  o2 := place_order(buyer, one, 'key-auto-0001');
  perform confirm_payment(o2, 'pi_a', 6350);
  perform mark_shipped(o2, 'UPS', '1Z', current_date + 20);
  update orders set shipped_at = now() - interval '15 days' where id = o2;
  assert auto_confirm_deliveries() = 0, 'not due before arrival';
  update orders set estimated_arrival = current_date - 8 where id = o2;
  assert auto_confirm_deliveries() = 1;
  assert record_transfer(o2, 'tr_a', supplier_share_cents(o2)) = 'completed';
  begin
    perform start_refund(o2, false);
    raise exception 'expected cannot_refund';
  exception when others then assert sqlerrm = 'cannot_refund', 'wrong error: ' || sqlerrm; end;
  update orders set status = 'disputed' where id = o2;  -- late chargeback
  assert resolve_problem_for_supplier(o2) = 'completed', 'must not be paid twice';

  -- A late payment's refund never adds stock.
  before := (select sum(on_hand) from stock_levels);
  o := (select id from orders where idempotency_key = 'key-test-0003');
  assert record_refund(o, 're_late', 10000, true) = 'refunded';
  assert (select sum(on_hand) from stock_levels) = before;

  assert is_platform_admin('00000000-0000-0000-0000-0000000000c1');
  assert not is_platform_admin('00000000-0000-0000-0000-0000000000a1');

  -- Unverified suppliers can't sell.
  update companies set verification = 'pending' where id = supplier;
  begin
    perform place_order(buyer, one, 'key-unver-001');
    raise exception 'expected invalid_items';
  exception when others then assert sqlerrm = 'invalid_items', 'wrong error: ' || sqlerrm; end;
  -- One unpaid order the supplier must not see yet.
  update companies set verification = 'verified' where id = supplier;
  perform place_order(buyer, one, 'key-unpaid-01');
end $$;

-- 9. Browser rules again, for each kind of visitor.
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
begin
  assert (select count(*) from products) = 1, 'visitors see live products';
  assert (select count(*) from companies) = 1, 'visitors only see live suppliers';
  begin perform 1 from orders; raise exception 'visitors must not read orders';
  exception when insufficient_privilege then null; end;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$
begin
  assert (select count(*) from orders where status in ('pending_payment', 'cancelled') and paid_at is null) = 0, 'supplier must not see unpaid orders';
  assert (select count(*) from orders) > 0, 'supplier sees paid orders';
  begin update products set title = 'x'; raise exception 'browser must not write products';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$
begin
  assert (select count(*) from quotes) = 0, 'buyer B must not see buyer A quotes';
end $$;
reset role;

select 'ALL TESTS PASSED' as result;
