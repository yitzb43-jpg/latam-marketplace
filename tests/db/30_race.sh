#!/usr/bin/env bash
# Race test: 20 buyers try to buy the LAST 5 bags at the same instant.
# Exactly 5 must succeed and stock must end at exactly 0 available, never below.
set -euo pipefail
PSQL="psql -h ${PGHOST:-/tmp} -p ${PGPORT:-5433} -U postgres -d ${PGDATABASE:-mp_test} -qtA"
$PSQL -c "update stock_levels set on_hand = reserved; select adjust_stock('30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',5,'restock');" >/dev/null
for i in $(seq 1 20); do
  ( $PSQL -c "select place_order('10000000-0000-0000-0000-00000000000b','[{\"variant_id\":\"30000000-0000-0000-0000-000000000001\",\"quantity\":1}]','race-key-$i-$$')" >/dev/null 2>&1 && echo ok || echo sold_out ) &
done | sort | uniq -c
wait
avail=$($PSQL -c "select sum(available) from stock_levels")
made=$($PSQL -c "select count(*) from orders where idempotency_key like 'race-key-%'")
echo "orders created: $made, available now: $avail"
[ "$made" = "5" ] && [ "$avail" = "0" ] && echo "RACE TEST PASSED" || { echo "RACE TEST FAILED"; exit 1; }
