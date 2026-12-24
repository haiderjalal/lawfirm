#!/usr/bin/env bash
# Runs the schema and access-control tests against a LOCAL Postgres (not your Supabase project).
# Requires psql and a running server. Usage: PGURL=postgres://postgres@localhost:5432 ./run-local-tests.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
MIG="$HERE/../migrations"
PGURL="${PGURL:-postgres://postgres@localhost:5432}"
DB="law_platform_test"

psql "$PGURL/postgres" -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB"
P="psql $PGURL/$DB -v ON_ERROR_STOP=1 -q"
$P -f "$HERE/00_local_supabase_stub.sql"
$P -f "$MIG/0001_core_schema.sql" 2>&1 | grep -v 'NOTICE:  trigger' || true
$P -f "$MIG/0002_seed_templates.sql" 2>&1 | grep -v 'NOTICE:  trigger' || true
# Supabase grants table privileges to 'authenticated' by default; RLS does the restricting.
$P -c "grant select, insert, update, delete on all tables in schema public to authenticated;" \
   -c "grant usage, select on all sequences in schema public to authenticated;" \
   -c "grant execute on all functions in schema public to authenticated, anon;" \
   -c "grant select, insert, update, delete on storage.objects, storage.buckets to authenticated;"
$P -f "$HERE/10_rls_and_trigger_tests.sql" 2>&1 | grep -E "PASS|FAIL|ERROR|COMPLETE" | sed 's/^.*NOTICE:  //'
