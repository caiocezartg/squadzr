#!/usr/bin/env bash
# CI only. Boot the actual image against a disposable, isolated PostgreSQL.
set -euo pipefail
image=${1:?API image required}
dir=$(mktemp -d)
network=$(docker network create --internal "squadzr-ci-$$")
trap '
  if [[ -n ${api:-} ]]; then docker rm -fv "$api" >/dev/null; fi
  if [[ -n ${db:-} ]]; then docker rm -fv "$db" >/dev/null; fi
  docker network rm "$network" >/dev/null
  rm -f "$dir/api.env"
  rmdir "$dir"
' EXIT

db=$(docker run -d --network "$network" --network-alias postgres \
  --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=postgres \
  --health-cmd 'pg_isready -h 127.0.0.1 -U postgres' --health-interval 1s postgres:16-alpine)
for _ in {1..30}; do
  if [[ $(docker inspect -f '{{.State.Health.Status}}' "$db") == healthy ]]; then break; fi
  sleep 1
done

cat > "$dir/api.env" <<'ENV'
NODE_ENV=production
DATABASE_URL=postgresql://postgres:postgres@postgres:5432/postgres
BETTER_AUTH_SECRET=local-only-throwaway-secret-for-image-test
DISCORD_CLIENT_ID=local
DISCORD_CLIENT_SECRET=local
EDGE_AUTH_TOKEN=local-only-throwaway-token-for-image-test
ENV
chmod 644 "$dir/api.env"
api=$(docker run -d --network "$network" -v "$dir/api.env:/run/secrets/api.env:ro" "$image")
for _ in {1..30}; do
  if docker exec "$api" bun -e '
    const base = "http://127.0.0.1:3000"
    if (!(await fetch(base + "/health/ready")).ok) process.exit(1)
    if ((await fetch(base + "/api/games?limit=1")).status !== 403) process.exit(1)
  ' 2>/dev/null; then exit 0; fi
  if [[ $(docker inspect -f '{{.State.Running}}' "$api") != true ]]; then break; fi
  sleep 1
done
docker logs "$api"
exit 1
