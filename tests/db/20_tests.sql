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
  assert (select count(*) from ledger_entries) = 0, 'ledger hidden from browser';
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

select 'ALL TESTS PASSED' as result;
