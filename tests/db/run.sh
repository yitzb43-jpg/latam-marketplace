#!/usr/bin/env bash
# Runs the database tests against a throwaway local Postgres database.
# Usage: PGHOST=/tmp PGPORT=5433 tests/db/run.sh
set -euo pipefail
cd "$(dirname "$0")"
export PGDATABASE=mp_test
P="psql -h ${PGHOST:-/tmp} -p ${PGPORT:-5433} -U postgres -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists mp_test" -c "create database mp_test"
$P -f 00_supabase_stub.sql
for f in ../../supabase/migrations/*.sql; do $P -f "$f"; done
$P -f 10_seed.sql >/dev/null
$P -f 20_tests.sql
bash 30_race.sh
