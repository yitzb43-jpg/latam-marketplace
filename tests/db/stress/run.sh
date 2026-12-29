#!/usr/bin/env bash
# Stress test: many simulated buyers, suppliers and Stripe webhooks hit the database at once.
# Usage: PGHOST=/tmp PGPORT=5433 tests/db/stress/run.sh [clients] [seconds]
# Afterwards it checks that stock and money still add up exactly (invariants.sql).
set -euo pipefail
cd "$(dirname "$0")"
CLIENTS=${1:-32}
SECONDS_TO_RUN=${2:-60}
export PGDATABASE=mp_stress PGUSER=${PGUSER:-postgres}
P="psql -h ${PGHOST:-/tmp} -p ${PGPORT:-5433} -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists mp_stress" -c "create database mp_stress"
$P -f ../00_supabase_stub.sql
for f in ../../../supabase/migrations/*.sql; do $P -f "$f"; done
$P -f setup.sql >/dev/null

# Weights (@N): mostly checkouts and payments, plus failures, expiries, refunds, payouts, restocks.
# Any unexpected database error (deadlock, broken rule) aborts that client and fails the test.
pgbench -h "${PGHOST:-/tmp}" -p "${PGPORT:-5433}" -n -c "$CLIENTS" -j 4 -T "$SECONDS_TO_RUN" \
  -f checkout.pgbench@40 -f pay.pgbench@25 -f fail_payment.pgbench@6 -f expire.pgbench@6 \
  -f refund.pgbench@4 -f fulfil.pgbench@10 -f restock.pgbench@9 \
  --failures-detailed 2>&1 | tee pgbench.log | grep -E "transactions|failed|tps|aborted|duration|clients" || true

# Deadlocks are counted as "failed transactions" by pgbench: we require zero.
if grep -qE "aborted in command|error:|ERROR|number of failed transactions: [1-9]" pgbench.log; then
  echo "STRESS TEST FAILED: unexpected database errors"; grep -E "error|ERROR" pgbench.log | sort | uniq -c | head; exit 1
fi

$P -f invariants.sql | tee invariants.log
grep -q "ALL INVARIANTS HOLD" invariants.log
