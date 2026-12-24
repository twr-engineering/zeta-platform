#!/usr/bin/env bash
# Builds and serves Comps on :3913 with a throwaway local database, for the verify skill.
# Usage: start.sh        build, reset the sample data, start
#        start.sh stop   stop the server
set -euo pipefail
cd "$(dirname "$0")/../../.."   # apps/comps
RUN="${TMPDIR:-/tmp}/zeta-verify"; mkdir -p "$RUN"
PORT=3913

stop() {
  [ -f "$RUN/pid" ] && kill "$(cat "$RUN/pid")" 2>/dev/null || true
  rm -f "$RUN/pid"
}
stop
[ "${1:-}" = stop ] && exit 0

# Always this database on this machine: a DATABASE_URI from the shell or .env is never used.
export DATABASE_URI="postgres://zeta:zeta@127.0.0.1:5432/zeta_verify"
export PAYLOAD_SECRET="verify-only-not-a-secret" APP_ENV="development" NEXT_TELEMETRY_DISABLED=1
export ADMIN_EMAIL="e2e-jong@example.test"
case "${STORAGE_S3_ENDPOINT:-}" in
  "" | http://127.0.0.1:* | http://localhost:*) ;;
  *) echo "STORAGE_S3_ENDPOINT is not a local store. Unset it first." >&2; exit 1 ;;
esac

if ! pg_isready -q -h 127.0.0.1 -p 5432; then
  service postgresql start >/dev/null 2>&1 || true
  for _ in $(seq 1 20); do pg_isready -q -h 127.0.0.1 -p 5432 && break; sleep 0.5; done
  pg_isready -q -h 127.0.0.1 -p 5432 || { echo "PostgreSQL is not running on port 5432." >&2; exit 1; }
fi
if ! psql "$DATABASE_URI" -c 'select 1' >/dev/null 2>&1; then
  role="create role zeta login createdb password 'zeta'"
  if [ "$(id -u)" = 0 ]; then su postgres -c "psql -qc \"$role\"" 2>/dev/null || true; else psql -h 127.0.0.1 -d postgres -qc "$role" 2>/dev/null || true; fi
  PGPASSWORD=zeta createdb -h 127.0.0.1 -U zeta zeta_verify
fi

[ -d node_modules ] || pnpm install --frozen-lockfile
echo "Migrating"
(cd ../cms && pnpm -s payload migrate >"$RUN/migrate.log" 2>&1) || { tail -20 "$RUN/migrate.log" >&2; exit 1; }
# "payload migrate" can stop early and still exit 0, so make sure the tables are there.
psql "$DATABASE_URI" -Atc 'select count(*) from cms.payload_migrations' >/dev/null || { echo "The migrations did not run. Try again." >&2; exit 1; }
echo "Adding test users and sample deals"
node --import tsx scripts/e2e-seed.ts >"$RUN/seed.log" 2>&1 && node --import tsx scripts/seed-sample.ts --reset >>"$RUN/seed.log" 2>&1 || { tail -20 "$RUN/seed.log" >&2; exit 1; }
echo "Building"
pnpm -s build >"$RUN/build.log" 2>&1 || { tail -40 "$RUN/build.log" >&2; exit 1; }
nohup node node_modules/next/dist/bin/next start -p "$PORT" >"$RUN/server.log" 2>&1 &
echo $! >"$RUN/pid"
for _ in $(seq 1 60); do curl -fs -o /dev/null "http://localhost:$PORT/login" && { echo "Ready: http://localhost:$PORT"; exit 0; }; sleep 0.5; done
tail -20 "$RUN/server.log" >&2; exit 1
