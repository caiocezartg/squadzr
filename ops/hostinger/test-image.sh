#!/usr/bin/env bash
# CI only. Boot the actual image against a disposable, isolated PostgreSQL, first with Sentry off and then
# with Sentry on, pointed at a fake ingest endpoint. The network is internal: nothing reaches the outside.
set -euo pipefail
image=${1:?API image required}
dir=$(mktemp -d)
network=$(docker network create --internal "squadzr-ci-$$")
trap '
  if [[ -n ${peer:-} ]]; then docker rm -fv "$peer" >/dev/null; fi
  if [[ -n ${api:-} ]]; then docker rm -fv "$api" >/dev/null; fi
  if [[ -n ${ingest:-} ]]; then docker rm -fv "$ingest" >/dev/null; fi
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

# Prints every envelope it receives, as Sentry would get it.
ingest=$(docker run -d --network "$network" --network-alias ingest --entrypoint bun "$image" -e '
  Bun.serve({ port: 9000, async fetch(request) {
    console.log(new URL(request.url).pathname, await request.text())
    return Response.json({})
  } })
')

boot_api() {
  api=$(docker run -d --network "$network" --network-alias api -v "$dir/api.env:/run/secrets/api.env:ro" "$image")
  for _ in {1..30}; do
    if docker exec "$api" bun -e '
      const base = "http://127.0.0.1:3000"
      if (!(await fetch(base + "/health/ready")).ok) process.exit(1)
      if ((await fetch(base + "/api/games?limit=1")).status !== 403) process.exit(1)
    ' 2>/dev/null; then
      return 0
    fi
    if [[ $(docker inspect -f '{{.State.Running}}' "$api") != true ]]; then break; fi
    sleep 1
  done
  docker logs "$api"
  return 1
}

# During a rolling deploy the old task must drain even with an upgraded connection.
stop_api_with_open_socket() {
  peer=$(docker run -d --network "$network" --entrypoint bun "$image" -e '
    const socket = new WebSocket("ws://api:3000/ws", {
      headers: { Origin: "http://localhost:5173", "x-squadzr-edge-auth": "local-only-throwaway-token-for-image-test" }
    })
    socket.onmessage = ({ data }) => {
      if (JSON.parse(data).type === "protocol") console.log("connected")
    }
    socket.onclose = ({ code }) => process.exit(code === 1000 ? 0 : 1)
    setTimeout(() => process.exit(1), 30000)
  ')
  for _ in {1..10}; do
    if [[ $(docker logs "$peer") == connected ]]; then
      docker stop -t 10 "$api" >/dev/null
      if [[ $(docker inspect -f '{{.State.ExitCode}}' "$api") == 0 && $(docker wait "$peer") == 0 ]]; then
        docker rm -fv "$peer" "$api" >/dev/null
        peer='' api=''
        return 0
      fi
      break
    fi
    sleep 1
  done
  echo "API did not complete a clean WebSocket shutdown" >&2
  docker logs "$api"
  docker logs "$peer"
  return 1
}

# An unhandled error of the real API: a read of a table that is gone.
fail_a_request() {
  docker exec "$db" psql -qU postgres -c 'ALTER TABLE games RENAME TO games_gone'
  docker exec "$api" bun -e '
    const response = await fetch("http://127.0.0.1:3000/api/games?limit=1&planted=query", { headers: {
      "x-squadzr-edge-auth": "local-only-throwaway-token-for-image-test",
      "cf-connecting-ip": "203.0.113.77",
      authorization: "Bearer planted-authorization",
      cookie: "planted=cookie"
    } })
    if (response.status !== 500) process.exit(1)
  '
  docker exec "$db" psql -qU postgres -c 'ALTER TABLE games_gone RENAME TO games'
}

cat > "$dir/api.env" <<'ENV'
DATABASE_URL=postgresql://postgres:postgres@postgres:5432/postgres
BETTER_AUTH_SECRET=local-only-throwaway-secret-for-image-test
DISCORD_CLIENT_ID=local
DISCORD_CLIENT_SECRET=local
EDGE_AUTH_TOKEN=local-only-throwaway-token-for-image-test
SQUADZR_REVISION=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
ENV
chmod 644 "$dir/api.env"

boot_api
bun_version=$(docker exec "$api" bun --version)
if [[ $bun_version != 1.3.8 ]]; then echo "Unexpected Bun $bun_version" >&2; exit 1; fi
fail_a_request
stop_api_with_open_socket
if [[ -n $(docker logs "$ingest" 2>&1) ]]; then echo "The API sent something without a DSN" >&2; exit 1; fi

cat >> "$dir/api.env" <<'ENV'
SENTRY_DSN=http://publickey@ingest:9000/1
SENTRY_TRACES_SAMPLE_RATE=1
ENV
boot_api
fail_a_request
stop_api_with_open_socket
sent=$(docker logs "$ingest" 2>&1)
for expected in '"type":"event"' '"type":"log"' '"type":"span"' '"transaction":"GET /api/games"' '"release":"[0-9a-f]\{40\}"'; do
  if ! grep -q "$expected" <<< "$sent"; then echo "Sentry did not receive $expected" >&2; echo "$sent"; exit 1; fi
done
if [[ $(grep -c '^{"type":"event"' <<< "$sent") != 1 ]]; then echo "Expected exactly one event" >&2; echo "$sent"; exit 1; fi
if grep -E 'planted|203\.0\.113\.77|throwaway|/health' <<< "$sent"; then
  echo "Sentry received data that must stay here" >&2
  exit 1
fi
