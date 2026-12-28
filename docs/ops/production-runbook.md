# Production runbook

Since 2026-12-11 the production database and API run on the Hostinger VPS.
The [Cloudflare Workers](client-on-cloudflare-workers.md) still serve the site and invite images.
See [ADR 0007](../adr/0007-host-backend-on-hostinger.md) for hosting and
[ADR 0008](../adr/0008-deploy-api-with-dokploy-application.md) for delivery.

The offline database volume from cutover is stale. Use current production backups for recovery.
Keep the proxied DNS record on the VPS tunnel during an application rollback.

## Check production

1. Check [the site](https://squadzr.app/), [liveness](https://api.squadzr.app/health),
   [database readiness](https://api.squadzr.app/health/ready) and
   [a protected read](https://api.squadzr.app/api/games?limit=1). All four should return 200.
   Verify that the landing lists games, a signed-in session works and `/ws` connects.
   The two health routes bypass edge authentication, so test the protected read too.
2. Connect to the private Tailscale network and open Dokploy over HTTPS. In the Squadzr
   project, open **API** for Application deployments, logs and metrics. The production
   Compose service owns PostgreSQL, connectors and jobs. Inspect **Schedules** for image
   recovery, imports and backups. The panel is independent of the public tunnel.
3. Over SSH, run the following from the project directory. Keep logs private. Avoid printing
   resolved Compose configuration or container environments because they include secrets.

```sh
cd /home/projects/squadzr
docker compose ps
docker compose logs --since 10m --tail 60 postgres cloudflared
service=$(sed -n 's/^API_SERVICE=//p' .env)
docker service ps "$service"
docker service logs --since 10m --tail 60 "$service"
docker stats --no-stream
df -h /
curl -fsS -D - https://api.squadzr.app/health/ready -o /dev/null | grep -i x-squadzr-revision
```

If only protected reads fail with 403, check the edge secret. For 502 or 1033, check the
tunnel connections and the API. An unhealthy database can make readiness fail while the
process is still alive. Investigate the PostgreSQL logs and free space before restarting.
Keep a single API replica while sockets and rate limits use in-process state.

## The tunnel

The proxied `api.squadzr.app` CNAME points at the `squadzr-hostinger` tunnel. Its ingress
sends that hostname to `http://<API_SERVICE>:3000` on `squadzr-edge`. A separate hostname
accepts only the repository webhook described below. The final ingress rule returns 404.
Two `cloudflared` replicas normally provide eight connections. No API or database port is
published.

When rotating the VPS tunnel token in Cloudflare, save the new value in `secrets/tunnel.env`
and recreate the connectors using the managed Compose file. Confirm the connections and
protected read before closing the maintenance window.

## How a deploy happens

The seven CI checks run on pull requests into `development` and `main`. Only a green
promotion from this repository's `development` can merge into `main`. The resulting push
triggers the Workers workflow and Dokploy independently. Manual CI deploys nothing.

1. Configure **API** as an Application with Git source
   `https://github.com/caiocezartg/squadzr.git`, `main`, build path and Docker context
   `/`, Dockerfile `ops/hostinger/Dockerfile`. Disable submodules, previews and build
   environment file generation. Enable Auto Deploy on push and copy Watch Paths from
   `.github/workflows/verify-api.yml`. Use one replica, 768 MiB of RAM, a stop grace
   period of 60 s and three 10 MiB log files.
2. Create two attachable overlays in Dokploy. `squadzr-data` is internal with the
   database alias `postgres`. `squadzr-edge` connects the API to both tunnel connectors.
   Detach the API from `dokploy-network`. The connectors also join that network for
   the webhook. Publish no service ports.
3. Bind `/home/projects/squadzr/secrets/api.env` to `/run/secrets/api.env`. Only the
   API file is mounted. Migrations run before the new process starts. Keep the schema
   compatible with the running version throughout the rollout.
4. Configure Swarm to check `http://127.0.0.1:3000/health/ready` with Bun fetch,
   exiting nonzero on a non-2xx response. Use a 10 s interval, 5 s timeout, 30 s
   start period and three retries. Set `start-first` with parallelism 1 for updates
   and rollbacks. Roll back on failure during the 60 s update monitor window. Pause on
   failure during the 30 s rollback monitor. Swarm JSON durations are in nanoseconds.
5. The read-only `Verify API` workflow waits for the `x-squadzr-revision` header to
   match the promoted commit, checks again after 65 s and makes a protected read.
   Client-only releases can leave an older API SHA.

### Webhook delivery

The repository webhook sends JSON pushes to `https://hooks.squadzr.app/github` with
TLS verification. Dokploy's generic Git webhook does not validate GitHub signatures.
Cloudflare restricts the hostname to POSTs on that exact path without a query, from
GitHub hook IPs, with this repository and webhook ID and the ping or push event.
Worker subrequests are blocked. A URL rewrite applies the same checks and maps the
path to the private Application webhook. The tunnel forwards only that anchored path
to `http://dokploy:3000`. Keep the internal URL private.

For a 403, compare `gh api meta --jq .hooks` and the delivery headers with both
rules. When rotating the webhook token, update the rewrite and tunnel path together.
Check **Settings → Webhooks → Recent deliveries**. Ignored branches or unmatched
paths may return 301 in this Dokploy version. If a delivery is missed, check the
current `main` head and redeliver its push or click **Deploy**. Verify the revision
and public reads. Keep the administration hostname private.

## Roll back the API

Every minute a Dokploy server schedule runs
`bash /home/projects/squadzr/ops/hostinger/verified-image.sh <API_SERVICE>`. It tags
the healthy initial task or completed release as `squadzr-api:verified` and keeps one
`squadzr-api:previous`. The import uses the verified image. Tags share local layers.
Dokploy's nightly cleanup can remove the unused previous image. Check that it exists
before manual rollback. Otherwise revert through a PR. A fresh host has no fallback
until the schedule records its first healthy image. Avoid releasing during cleanup.

Swarm handles rollout failure first. After `rollback_completed` or `rollback_paused`,
the job pins the service to `:verified` so a late failure or reboot cannot reuse a
broken `:latest`. A failed recovery pauses for investigation. The job does not check
GitHub, build code or undo migrations. Failures outside the update window require
operator intervention.

For a regression, disable Auto Deploy and pause the verified-image schedule. Wait for
any build to finish and check image and schema compatibility. Prefer a revert through
the PR flow. For immediate recovery on the same host:

```sh
cd /home/projects/squadzr
service=$(sed -n 's/^API_SERVICE=//p' .env)
docker image inspect squadzr-api:previous --format '{{.Id}}'
docker service update --no-resolve-image --image squadzr-api:previous --detach=false \
  --update-failure-action pause "$service"
```

Verify the revision, readiness and protected reads. Once a corrected promotion is on
`main`, deploy it from Dokploy, confirm health and resume the schedule and Auto Deploy.

### Roll back the client

1. Open Cloudflare → Workers & Pages → `squadzr-web` → Deployments.
2. Click the three dots on the version to go back to, choose **Rollback**, and confirm.

The same step on the command line, which the drill used. `cf` is a devDependency of `client/` (after
`bun install`, it is in `client/node_modules/.bin`), and `cf auth whoami` shows whether it is signed
in. The repo does not depend on Wrangler, so do not use `wrangler rollback`.

```sh
cf workers deployments list --worker squadzr-web      # newest first: deployment id, date, version id
cf workers deployments create --worker squadzr-web --strategy percentage \
  --versions '[{"version_id":"<version id to go back to>","percentage":100}]'
```

The version ids in the list are the full ids. The second command takes effect at once: in the drill
the site answered 200 on the first probe. To roll forward, run the same command with the version id
that was active before. Cloudflare keeps the last 100 versions.
Source: [Cloudflare, Rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).

**If `EDGE_AUTH_TOKEN` was rotated since the version you go back to,** `cf workers deployments create`
refuses unless you add `--bypass-deployment-checks` (its help text says so; the drill did not test
this, because the token had not changed since the target). Do not bypass it: the old version would
carry the old token and the API would answer 403 `EDGE_AUTH_REQUIRED`. Go back to a version newer than
the rotation, or roll forward with a fix.

If only the invite images are wrong, do the same for `squadzr-og`.

The next promotion deploys the newest `main` again over the rollback. Revert the bad pull request
first, or the bug comes back.

## Backup and restore

Dokploy runs `games-import` on **Saturdays at 04:00 UTC** (`0 4 * * 6`) and `db-backup`
at **06:00 UTC** each day.
Use **Schedules** for a manual run. The backup schedule rebuilds its image when
cleanup has removed it. The two jobs share a lock with edge token rotation. Over SSH,
choose the job you need.

```sh
cd /home/projects/squadzr
run_squadzr_job() (
  set -eu
  exec 9<.env
  flock -w 900 9
  docker compose run --rm --no-deps --pull never -T "$1"
)
run_squadzr_job db-backup
# run_squadzr_job games-import
```

The backup checks the PostgreSQL 16 archive, uploads it and verifies the remote size. Check
the actual object time and size in the private R2 bucket `squadzr-db-backups`. Production
dumps use `hostinger/postgres/squadzr-<UTC date>T<UTC time>Z.dump`.
The bucket expires dumps after 30 days. Daily snapshots can lose up to a day of
writes at the normal cadence, and more if a run is missed.

### Test a restore

Download a production dump from R2 into a private directory on a trusted machine and set
`DUMP` to its absolute path. This drill uses a disposable container with no network or
published ports. The downloaded archive contains user data. Protect it and remove the
local copy after verification.

```bash
(
  set -euo pipefail
  test -s "${DUMP:?}"
  check=$(docker run -d --rm --network none --tmpfs /var/lib/postgresql/data \
    -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16.16-trixie)
  trap 'docker rm -f "$check" >/dev/null' EXIT
  for attempt in {1..60}; do
    if docker exec "$check" pg_isready -q -U postgres -h 127.0.0.1; then break; fi
    sleep 1
  done
  docker exec "$check" pg_isready -q -U postgres -h 127.0.0.1
  docker exec "$check" createdb -U postgres restore_check
  docker exec -i "$check" pg_restore -U postgres --exit-on-error --no-owner --no-acl -d restore_check <"$DUMP"
  docker exec "$check" psql -U postgres -d restore_check -v ON_ERROR_STOP=1 \
    -c 'select count(*) from "user"' -c 'select count(*) from rooms' \
    -c 'select count(*) from games' -c 'select count(*) from drizzle.__drizzle_migrations'
)
```

Compare with counts at the backup time. For an actual recovery, restore into an empty database
owned by the application role, validate migrations and data, and retain the original database
until the replacement passes the public checks. Avoid applying a dump over a serving database.

### Recover production

1. Pause Auto Deploy and all schedules, including image recovery. Keep the public route
   under maintenance. Drain sockets, stop the API and confirm no writers remain.
2. Preserve the existing database. If possible, take a final consistent dump. Verify the
   selected archive with the drill above. On a replacement VPS, follow the host setup
   below and network instructions under "How a deploy happens". Start only PostgreSQL.
3. Restore to an empty database owned by `squadzr`. For a fresh installation initialized
   by `init.sql`, run this from `/home/projects/squadzr` with a private local dump:

   ```sh
   docker compose exec -T postgres pg_restore -U postgres --role=squadzr \
     --exit-on-error --no-owner --no-acl -d squadzr <"${DUMP:?}"
   ```

4. Compare table counts, sequences and migration history with the drill. Confirm the API
   and import job point at the restored database. Start a compatible API image and check
   readiness before bringing the connectors online. Keep the former host disconnected.
5. Repeat the public checks, confirm the revision, resume schedules and Auto Deploy,
   then verify a new R2 backup.

## Catalog import

Use **Schedules** or `run_squadzr_job games-import` above to run the verified image.
Admins can request an import in **Catalog → Import runs** once per 24 hours, including
failed attempts. The API runs these requests itself. Keep `IGDB_CLIENT_ID` and
`IGDB_CLIENT_SECRET` synchronized in `api.env` and `games-import.env` when rotating
Twitch credentials. Restart the API to pick up changes. Missing credentials disable
manual imports with `CATALOG_IMPORT_UNAVAILABLE`.

A run brings every released multiplayer game IGDB has, about 41,000, in about 250
requests, and takes about five minutes. It peaked at about 300 MB of the job's 512 MB
limit and 340 MB inside the API (measured 2026-12-23). Popularity reads IGDB, Steam's
most played chart and Twitch's top games. A chart that fails, changed its shape or
answers without any IGDB game is logged as `Catalog Import goes on without ...` and the
run succeeds without it. Scheduled runs are a week apart, so check the chart as soon as
that line appears.

Check the panel history (`catalog_import_runs`) and schedule logs. A scheduled run
skips with exit 0 and no new row if a run is requested or running. A safety stop or
failure exits 1. Investigate upstream responses before retrying. Keep the
fraction check enabled. For a reviewed, intentional reduction, back up first and
use a one-off override under the same lock, then verify the counts. Rolling the image
back to one from before the full catalog makes its import stop for safety, because it
fetches far fewer games than are listed: the catalog stays as it is.

```sh
cd /home/projects/squadzr
flock -w 900 .env docker compose run --rm --no-deps --pull never -T \
  -e CATALOG_IMPORT_OVERRIDE_FRACTION_CHECK=true games-import
```

## Administrative access

Verify the account's user or Discord ID. From the VPS project directory use the
verified image and the import job's database connection. Replace the placeholder first.
Add `--owner` before the ID only when appointing the single owner.

```sh
flock -w 900 .env docker compose run --rm --no-deps --pull never -T games-import \
  bun --no-env-file src/interface/scripts/grant-admin.ts '<user or Discord id>'
```

## Abuse limits

Check Cloudflare Security and API logs for HTTP 429 or socket closures with code 1013. The default limits are 300 requests per minute (`RATE_LIMIT_MAX`), 20
socket upgrades per minute (`WS_UPGRADES_PER_MINUTE`) and 10 simultaneous sockets
(`WS_MAX_CONNECTIONS_PER_IP`) per visitor address. Check the edge rules and
client address handling before changing limits in `api.env`. Restart the API after
changes and verify the rate-limit headers on a protected read.

## Errors, request log and traces (Sentry)

Three variables of the API control Sentry. Restart the API after changing one.

| Variable                    | Meaning                                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------- |
| `SENTRY_DSN`                | The kill switch. Unset or empty, the API does not load the SDK and sends nothing.                    |
| `SENTRY_TRACES_SAMPLE_RATE` | Share of requests that send a trace, from 0 to 1. The default is 0.25.                               |
| `SQUADZR_REVISION`          | Baked into the image. It is the release of every error, log record and trace. Do not set it by hand. |

**To turn Sentry off**, remove `SENTRY_DSN` and restart the API. If Sentry is down or slow, leave it: requests,
start and shutdown do not wait for it. Shutdown gives the last reports at most 2 s of the 60 s grace period.

What is sent:

- **Errors:** each `log.error` line is one event, background work included. It has the log line, the error's type,
  code, message and stack, and for a request its method, path, route and status. Client errors (4xx) send none.
- **Sign-in:** a failure Better Auth catches itself is also one event, with the line `Better Auth failed a request`.
  A refusal (cancelled, expired or forged sign-in) sends none and is at most a warning on stdout.
- **Request log:** one record per finished request, with method, route pattern, path, status, duration, request id and
  the user id when a session was resolved. Successful health checks are left out. No other log line is sent.
- **Traces:** one span per sampled request, with method, route and status. Health checks and WebSocket upgrades are
  left out. Requests to other hosts are not traced and carry no trace header.

What is never sent: cookies, `Authorization`, the edge header, any other header, bodies, query strings, IP addresses,
names, emails, tokens, Discord invite codes, connection strings, chat text, breadcrumbs, and the `detail`, `params`
or response body of a database or upstream error. A path that carries an invite code is sent as its route pattern.
A message that can quote a value is replaced by its log line. Read the full error on stdout, where the request line
also keeps the visitor's address (`remoteAddress`) for abuse investigation.
`server/src/infrastructure/observability/scrubbing.ts` lists every field that may leave.

Each process sends at most 100 events and 20,000 log records per hour. Of those 100, at most 5 can be sign-in failures
(`Better Auth failed a request`), because a visitor can provoke some; stdout has every one. The lines
`Sentry hourly cap reached` and `Sentry hourly cap total` (with the number dropped) appear on stdout only.

## Host files and credentials

Install `ops/hostinger/{compose.yaml,init.sql,edge-token.sh,verified-image.sh}` and
`ops/db-backup/` under `/home/projects/squadzr`. Link `compose.yaml` at the project root
to `ops/hostinger/compose.yaml` and use that same YAML in Dokploy's infrastructure Compose.
Record `COMPOSE_PROJECT_NAME` and the generated Application name (`API_SERVICE`) in
`.env`. Build the backup with `docker compose --profile jobs build db-backup`.
Keep `data/pgdata` and `secrets/` out of Git. Protect the directory at mode 0700,
the five files at 0600 and grant the Bun UID read access to the API file only with
`setfacl -m u:1000:r-- secrets/api.env`. Reapply it after replacing the file.
Use Bun-compatible literal values for the API, escaping interpolation where necessary.
Keep protected copies of configuration and credentials separately from database dumps.

| File in `secrets/` | Used for                                                                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `postgres.env`     | Initial administrator and application passwords. `init.sql` creates the non-superuser owner on first boot. Changing a file alone does not rotate an existing database password. |
| `api.env`          | Database connection, HTTP settings, shared cookie domain, Better Auth, Discord, IGDB, rate limits, origin lock and Sentry. Changing `BETTER_AUTH_SECRET` signs everyone out.    |
| `games-import.env` | Database connection and IGDB credentials. Keep these in sync with the API.                                                                                                      |
| `db-backup.env`    | Database connection, R2 credentials, endpoint, bucket and `R2_PREFIX=hostinger/postgres`.                                                                                       |
| `tunnel.env`       | VPS connector token.                                                                                                                                                            |

Dokploy reads the project at its host path. Its local jobs require the Docker
socket and CLI, Bash and flock.
Keep the loopback Traefik listener, private Tailscale Serve configuration and host metrics
tools when upgrading the panel. Verify the memory and CPU readings after an upgrade.

### The edge token

Use `scripts/rotate-edge-token.mjs`. It requires the logged-in `cf` CLI from
`client/node_modules/.bin` on your PATH and an OpenSSH host alias `squadzr-vps` with a verified host key and noninteractive access
as the project owner. Confirm the alias with `ssh -o BatchMode=yes squadzr-vps true`.
Keep the token out of arguments, logs and tickets.

```sh
bun scripts/rotate-edge-token.mjs rotate-dry
bun scripts/rotate-edge-token.mjs rotate
```

The dry run validates both Worker writes and the Transform Rule. A real rotation checks the
VPS, updates the API, then switches all three Cloudflare copies together.
Schedule it during low traffic. Some requests can return 403 during the change. If any write
fails, correct the cause and rerun `rotate` immediately. Emergency `revert` disables the lock
on the API with `bun scripts/rotate-edge-token.mjs revert`. Restore it promptly with
`rotate` and verify a protected read.
