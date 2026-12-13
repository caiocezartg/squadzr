# Production runbook

Since 2026-12-11 the production database and API run on the Hostinger VPS.
The [Cloudflare Workers](client-on-cloudflare-workers.md) still serve the site and invite images.
See [ADR 0007](../adr/0007-host-backend-on-hostinger.md) for hosting and
[ADR 0008](../adr/0008-deploy-api-with-dokploy-application.md) for delivery.

**Railway is a running standby with an independent database.** Its copy started diverging at
cutover. Sending traffic back without first syncing the latest writes risks losing data.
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
published. The former `squadzr-api` tunnel belongs to Railway.

When rotating the VPS tunnel token in Cloudflare, save the new value in `secrets/tunnel.env`
and recreate the connectors using the managed Compose file. Confirm the connections and
protected read before closing the maintenance window. Keep the Railway tunnel token separate.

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
Do not use the standby database to roll back code.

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

Dokploy runs `games-import` at **04:00 UTC** and `db-backup` at **06:00 UTC** each day.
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
dumps use `hostinger/postgres/squadzr-<UTC date>T<UTC time>Z.dump`. The old `postgres/`
prefix belongs to Railway. The bucket expires dumps after 30 days. Daily snapshots can
lose up to a day of writes at the normal cadence, and more if a run is missed.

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

### Return to Railway

1. Pause releases and scheduled writes on both hosts. Quiesce the active API, including
   existing sockets and background writes. Keep the public route in maintenance during handoff.
2. Preserve both sides. Take a fresh consistent dump of the Hostinger database. Verify its
   checksum and restore it to an empty, isolated Railway database compatible with the API.
   Compare all table counts and row digests, sequences, extensions and the migration journal
   against the same source snapshot. Stop if any check differs.
3. Point the Railway services at the verified database and check the API privately. Verify the
   current edge secret, OAuth settings, cookie scope and tunnel health. Keep the VPS from
   accepting writes. Switch the proxied CNAME to the Railway tunnel only after these checks.
4. Repeat the public checks and verify new traffic at the intended origin. Resume jobs on the
   primary and take a fresh backup. Once it accepts writes, switching back requires another sync.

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

| File in `secrets/` | Used for |
| --- | --- |
| `postgres.env` | Initial administrator and application passwords. `init.sql` creates the non-superuser owner on first boot. Changing a file alone does not rotate an existing database password. |
| `api.env` | Database connection, HTTP settings, shared cookie domain, Better Auth, Discord, IGDB, rate limits and origin lock. Changing `BETTER_AUTH_SECRET` signs everyone out. |
| `games-import.env` | Database connection and IGDB credentials. Keep these in sync with the API. |
| `db-backup.env` | Database connection, R2 credentials, endpoint, bucket and `R2_PREFIX=hostinger/postgres`. |
| `tunnel.env` | VPS connector token. |

Dokploy reads the project at its host path. Its local jobs require the Docker
socket and CLI, Bash and flock.
Keep the loopback Traefik listener, private Tailscale Serve configuration and host metrics
tools when upgrading the panel. Verify the memory and CPU readings after an upgrade.

### The edge token

Use `scripts/rotate-edge-token.mjs`. It requires the logged-in `cf` CLI from
`client/node_modules/.bin`, the Railway CLI linked to `squadzr/production`, and an
OpenSSH host alias `squadzr-vps` with a verified host key and noninteractive access
as the project owner. Confirm the alias with `ssh -o BatchMode=yes squadzr-vps true`.
Keep the token out of arguments, logs and tickets.

```sh
bun scripts/rotate-edge-token.mjs rotate-dry
bun scripts/rotate-edge-token.mjs rotate
```

The dry run validates both Worker writes and the Transform Rule. A real rotation checks the
VPS, updates the standby and active API, then switches all three Cloudflare copies together.
Schedule it during low traffic. Some requests can return 403 during the change. If any write
fails, correct the cause and rerun `rotate` immediately. Emergency `revert` disables the lock
on both origins. Restore it promptly with `rotate` and verify a protected read.

## Railway reference

<details>
<summary>Historical procedures and measurements from before the Hostinger cutover</summary>

The following procedures describe the old Railway deployment. The live database, tunnel,
backup prefix and release mechanism are the ones above. Check the [standby notes](catalog-import-railway.md)
before servicing Railway. A DNS-only rollback would discard writes made on Hostinger.

Railway commands below need the Railway CLI, linked once from a checkout of the repository:

```sh
railway link --project squadzr --environment production
```

### Former deployment flow

1. A task pull request merges into `development`. **This deploys nothing.**
2. When you want a release, open a promotion pull request `development → main`. Only that pull
   request is allowed into `main` (the `promotion-source` check).
3. CI runs on the pull request. You merge it when every check is green.
4. The merge is a push to `main`. CI runs again on that push.
5. When CI succeeds, two things deploy on their own:
   - **Railway** deploys `api` and `games-import`. Both use "Wait for CI", so Railway waits for the
     push's checks. A push that touches only `client/` deploys neither.
   - **GitHub Actions** runs `deploy-client.yml`. It builds the commit CI tested and deploys the
     Workers `squadzr-web` and `squadzr-og`.
6. Before the new `api` container starts, Railway runs the **migrations** (the pre-deploy command).
   The API owns them. The cron has none.
7. Railway only sends traffic to the new `api` when `/health/ready` answers.

If CI fails, nothing deploys. More: [`docs/ci/quality-gates.md`](../ci/quality-gates.md).

### The site or API is down and nothing was deployed

Check in this order and stop at the first thing that is wrong:

1. Open `https://api.squadzr.app/health`. It skips the edge lock, so it answers 200 whenever the API is up.
2. If it does not answer, check `cloudflared`: `railway logs --service cloudflared --lines 50` and the
   tunnel status calls in [`catalog-import-railway.md`, "The tunnel"](catalog-import-railway.md#the-tunnel)
   (the code block under "Health and checks"). A healthy tunnel has 2 clients and 8 connections.
3. Run `railway status` and look at `api` and `postgres`. If one crashed, `railway restart --service <name>`,
   or `railway redeploy --service <name>` if the restart does not bring it back.
4. Run `railway usage`. At the hard limit Railway has taken everything offline: see
   [Railway hard limit](#railway-hard-limit).
5. Last resort, if the tunnel itself cannot be fixed: serve `api.squadzr.app` from a public Railway domain
   again ([`catalog-import-railway.md`, "The tunnel"](catalog-import-railway.md#the-tunnel), the paragraphs
   "Roll back to a public Railway domain" and "Re-add the public domain").

### Roll back

Roll back first, find the cause after. After any rollback, open `https://squadzr.app`, sign in, and
check that `https://api.squadzr.app/health/ready` answers 200.

Drill done 2026-11-13: both rollbacks were run in production and rolled forward again, one at a time
(API with the command line below, client with `cf`). No request failed. The dashboard clicks were not
used.

Check the result of every rollback with these three, not only `/health/ready`:

- `https://api.squadzr.app/api/games?limit=1` answers 200. It goes through the edge lock, so it fails
  with 403 if the API and Cloudflare disagree about `EDGE_AUTH_TOKEN`.
- `https://squadzr.app/` answers 200 and the landing lists the popular games. The landing hides an
  API failure (it renders without games), so a 200 alone does not prove the Worker reaches the API.
- Sign in with Discord.

#### Restore an earlier Railway image

> **Do not roll back if `EDGE_AUTH_TOKEN` or `BETTER_AUTH_SECRET` changed after the deployment you
> would go back to.** Railway restores that deployment's variables too. The API would come back with
> the old edge token and refuse every request, or a leaked auth secret would be valid again. Use the
> second way below.

To check the edge token without printing it, list the `squadzr-web` deployments with
`cf workers deployments list --worker squadzr-web`. A deployment with the annotation
`workers/triggered_by: secret` is a secret change. If one is newer than the deployment you want, the
token changed after it. Railway keeps no history of variable changes, so for `BETTER_AUTH_SECRET`
the only clue is that no `api` deployment sits between the target and the active one except the one
you know about. The safest target is the previous deployment of the same commit.

1. Open Railway → `squadzr` → `production` → `api` → Deployments.
2. Click the three dots on the last deployment that worked, choose **Rollback**, and confirm.
   Railway restores that deployment's image **and its variables**. Then open `https://squadzr.app`
   and sign in.
3. Rollback **does not undo migrations**. The old code now runs on the new database. If the
   migration removed or renamed something the old code needs, use the second way below instead.

The same step on the command line, which the drill used (the Railway CLI has no rollback command, but
its `api` command reaches the GraphQL API; link the repository first, see the top of this page):

```sh
railway status --json                      # ids of the environment and the services
railway api 'query { deployments(first: 10, input: {projectId: "7ba44a9d-4c58-4075-9b3b-019793ed88d5", environmentId: "<environment id>", serviceId: "<api service id>"}) { edges { node { id status createdAt canRollback meta } } } }'
railway api 'mutation { deploymentRollback(id: "<deployment id>") }'
```

Pick a deployment with `canRollback: true` (a `REMOVED` one is fine, it is only an old one). Rollback
starts a **new** deployment with `meta.reason` `rollback`, built from the old image, so it has a new id.
In the drill it served about 30 seconds later and no request failed: the old container kept serving
until the new one answered `/health/ready`, and was removed about a minute after.

To roll forward again, roll back to the deployment that was active before. It still shows
`canRollback: true`. Compare `meta.commitHash` and `meta.imageDigest` with what you had.

The second way, which is slower: revert the bad pull request on `development` (a new pull request
with `git revert`), merge it, then promote it to `main` as usual.

Source: [Railway, Deployment Actions](https://docs.railway.com/deployments/deployment-actions#rollback).
Railway keeps old deployments only for the time its plan allows. An older one has no Rollback button.

### A failed migration

**What it looks like.** The `api` deployment in Railway fails before it starts. The deployment logs
end with `Migration failed:` and the database error. The new container never starts, so
`/health/ready` is still served by the previous deployment. Visitors notice nothing.

**Why it is safe.** The pre-deploy command is `cd server && bun --no-env-file
src/interface/scripts/migrate.ts` (`.railway/railway.ts`). Railway does not retry it, and a failure
stops the deployment ([Railway, pre-deploy command](https://docs.railway.com/deployments/pre-deploy-command)).
The script runs every pending migration in one database transaction (Drizzle's migrator), so a
failed one leaves the database as it was. The script exits with code 1 on any failure.

**What to do.**

1. Do not roll back. The old version is still serving.
2. Read the error. In the dashboard, open the failed deployment. On the command line,
   `railway deployment list --service api` gives the id, then
   `railway logs <deployment id> --service api --deployment --lines 200`.
3. Fix it forward: a pull request into `development` with a **new** migration or a fix to the
   one that did not apply. Never edit a migration that already ran in production.
4. Promote again.

A migration that hangs does not fail by itself: `.railway/railway.ts` sets no pre-deploy timeout, so
the deployment stays in progress. If it has been running for more than a few minutes, cancel it in
the dashboard and read the logs.

### Railway backups

Set up and verified on 2026-11-15 ([#136](https://github.com/caiocezartg/squadzr/issues/136)): a manual
run uploaded a dump, the dump restored into a throwaway PostgreSQL 16 database with the production row
counts, and a run with a wrong key ended as failed. The production restore below has not been run on
the production database.

#### Set up (once)

The `db-backup` service builds from `main`, so it is created only after the change is there.

1. Merge the change into `main` with the promotion pull request, and wait for CI to pass. If you
   apply before this, the first build fails because `main` has no `ops/db-backup/`.
2. `railway config plan`, read it (it should only create `db-backup`), then `railway config apply`
   (`catalog-import-railway.md`, "Apply a config change").
3. Check the service's deployment trigger with the `deploymentTriggers` query in
   `catalog-import-railway.md`, with the `db-backup` service id. An empty list means later pushes to
   `ops/db-backup/` do not redeploy it: connect the repository in the service's Settings. On
   2026-11-15 `config apply` created the trigger but with `checkSuites: false`, so it would not wait
   for CI. Turn "Wait for CI" on in the service's Settings, or with
   `railway api 'mutation { deploymentTriggerUpdate(id: "<trigger id>", input: { checkSuites: true }) { checkSuites } }'`
   (the trigger id comes from the same query, with `id` added to the node).
4. The owner creates the R2 key (R2 → Manage API tokens → Create Account API token, **Object Read &
   Write** on `squadzr-db-backups` only) and sets `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` on
   `db-backup` in the Railway dashboard. The values are never written anywhere else. Also set
   `R2_ENDPOINT` to the bucket's S3 endpoint (R2 → `squadzr-db-backups` → Settings → S3 API, without
   the bucket name at the end). It is not a secret, but it carries the account id, which the public
   repository does not publish.
5. Run a backup by hand (below) and check the dump is in the bucket. To prove a failure shows up,
   do it once with made-up key values first: the run ends as **Crashed** with `InvalidArgument` from
   `PutObject`.

#### Where the dumps are

- A Railway cron service, `db-backup`, runs every day at **06:00 UTC** (after the 04:00 UTC Catalog
  Import). It runs `pg_dump --format=custom --no-owner --no-acl` with a PostgreSQL 16 client and
  uploads the file with the AWS CLI. The code is in `ops/db-backup/`; the service is in
  `.railway/railway.ts`.
- The bucket is the private R2 bucket **`squadzr-db-backups`**, with no public URL and no custom
  domain. Dumps are at `postgres/squadzr-<UTC date>T<UTC time>Z.dump`, for example
  `postgres/squadzr-2026-11-15T060003Z.dump`.
- A lifecycle rule, `delete-dumps-after-30-days`, deletes a dump 30 days after it was written. A second
  rule aborts incomplete uploads after one day. Both are in the bucket's Settings in the Cloudflare
  dashboard.
- The recovery point is up to 24 hours. There is no point-in-time recovery.
- A run that fails (dump or upload) exits non-zero, and Railway shows it as failed in the service's
  Deployments. Nothing else alerts you: look at the service after the first week, then now and then.

#### Run a backup by hand

Deploying the service does not run it: only the schedule or a manual run does. Run it from the
dashboard (Railway → `db-backup` → the cron run's menu), or with the API, which is how it was run on
2026-11-15 (the service instance id comes from
`railway api 'query { serviceInstance(environmentId: "<production id>", serviceId: "<db-backup id>") { id } }'`):

```sh
railway api 'mutation { deploymentInstanceExecutionCreate(input: { serviceInstanceId: "<service instance id>" }) }'
```

The schedule stays in place. Then read the run's log, which ends with the size and the key (never a
secret). From a folder linked to the project:

```sh
railway logs --service db-backup --environment production --deployment <deployment id>
```

A good run ends with `db-backup: done, <bytes> bytes at s3://squadzr-db-backups/postgres/<dump name>`,
and the deployment stays **Success**. A failed run turns it **Crashed**.

#### Download a dump

Dashboard: Cloudflare → R2 Object Storage → `squadzr-db-backups` → Objects → `postgres/` → the dump →
Download.

On the command line, with the `cf` CLI (a devDependency of `client/`, so it is in
`client/node_modules/.bin` after `bun install`; `cf auth whoami` shows whether it is signed in):

```sh
cf r2 objects get postgres/<dump name> --bucket-name squadzr-db-backups -q > ./<dump name>
```

The file starts with `PGDMP` and has the size the run logged.

#### Restore into a throwaway database

This is how to check a backup is good. It touches nothing in production. It needs Docker, and the
dump in the current folder.

```sh
docker run -d --name pg-restore-check -e POSTGRES_PASSWORD=restore postgres:16.16-alpine3.24
docker exec pg-restore-check sh -c 'until pg_isready -U postgres -h 127.0.0.1 -q; do sleep 1; done; createdb -U postgres restore_check'
docker cp ./<dump name> pg-restore-check:/tmp/restore.dump
docker exec pg-restore-check pg_restore -U postgres --no-owner --dbname restore_check /tmp/restore.dump
docker exec pg-restore-check psql -U postgres -d restore_check -c 'select count(*) from "user"' -c 'select count(*) from rooms' -c 'select count(*) from games'
docker rm -f pg-restore-check
```

`pg_restore` prints nothing and exits 0 when the restore is clean. `-h 127.0.0.1` waits for the real
server: the image's first-start server listens only on the socket and restarts. The Squads table is
named `rooms` and holds only open Squads. Compare the counts with production in the admin panel
(Overview: users and open Squads; Games: the total). The production database has no public
address, and `railway ssh` needs an SSH key registered on the account. The counts match only if
nothing changed since the dump.

#### Restore into production

Only if the production database is lost or damaged. It replaces what is there with the dump, so
everything written after the dump is lost. It was tested on a local copy of the schema (2026-11-15),
not on the production database.

1. Download the dump you want (above). Decide how far back to go: the newest dump is the default.
2. **Stop the writers.** Stop `api` so nothing writes during the restore: Railway → `api` → the active
   deployment → **Remove** (keep the service). The 04:00 cron and the 06:00 backup only run at their
   times; do not restore close to them.
3. **Reach the database.** The `postgres` service has no public address. Add a temporary TCP proxy to
   it: `postgres` → Settings → Networking → TCP Proxy → port `5432`. Copy the proxy's host and port
   from the dashboard. The password is the `postgres` service's `POSTGRES_PASSWORD`; read it from the
   dashboard and never paste it in a chat or a log.
4. **Empty the database, then restore.** From a PostgreSQL 16 client (the Docker image above works:
   `docker run --rm -it -v "$PWD:/dump" postgres:16.16-alpine3.24 sh`):

   ```sh
   export DB="postgresql://postgres@<proxy host>:<proxy port>/squadzr"
   psql "$DB" -v ON_ERROR_STOP=1 -c 'DROP SCHEMA IF EXISTS drizzle CASCADE' -c 'DROP SCHEMA public CASCADE' -c 'CREATE SCHEMA public'
   pg_restore --single-transaction --exit-on-error --no-owner --dbname "$DB" /dump/<dump name>
   ```

   Each command asks for the password. Dropping both schemas first matters: a table created by a
   migration newer than the dump would otherwise survive, while the migration journal
   (`drizzle.__drizzle_migrations`) comes back without that migration, and the next pre-deploy
   would fail trying to create the table again. Dropping `public` also drops the `pg_trgm` and
   `unaccent` extensions; the dump creates them again. `--single-transaction --exit-on-error` makes the
   restore all or nothing: any error rolls it back and leaves the empty schemas, so read the error,
   fix it and run `pg_restore` again.

5. **Delete the TCP proxy.**
6. **Start `api` again:** `api` → Deployments → the last deployment → **Redeploy**, or `railway
redeploy --service api`. The pre-deploy command runs the migrations, so a dump older than the
   newest migration is brought up to date. Then check `https://api.squadzr.app/health/ready`, open
   `https://squadzr.app`, and sign in with Discord.

If the database volume itself is gone, create the `postgres` service again from `.railway/railway.ts`
(`catalog-import-railway.md`, "Apply a config change") before step 3, then restore into the empty
database.

### Under attack

The API has no public address. Traffic reaches it only through the Cloudflare Tunnel, from the
Cloudflare proxy. These layers work from the outside in:

1. **Cloudflare proxy** absorbs DDoS traffic before it reaches Railway.
2. **WAF rule** blocks requests made by another zone's Worker.
3. **Rate limiting rule** (the one rule the Free plan allows): sign-in and the OAuth callback,
   5 requests per 10 seconds per IP, then 10 seconds blocked.
4. **Edge-auth header lock.** A Transform Rule writes the secret header `x-squadzr-edge-auth`. The
   API answers 403 to anything without it, except `/health` and `/health/ready`.
5. **The API's own limits**, per client address: 300 requests a minute, 20 WebSocket upgrades a
   minute and 10 open sockets (the next is closed with code 1013). The variables are in
   `catalog-import-railway.md`, "Abuse limits".

Details: `catalog-import-railway.md`, "The edge" and "Abuse limits".

#### If the attack gets through

1. Look first: the Security section of the `squadzr.app` zone in Cloudflare, and `railway logs --service api --lines 200`.
2. Turn on **Under Attack mode**: Cloudflare → `squadzr.app` → Overview → Quick Actions → Under
   Attack Mode. Visitors see a "Checking your browser" page for up to five seconds. It is off by
   default ([Cloudflare docs](https://developers.cloudflare.com/fundamentals/reference/under-attack-mode/)).
   It was not tested on this app. A challenge page cannot be answered by a plain API call, so open
   the site and sign in right after you turn it on.
3. When the attack ends, turn it off.

#### Raise a limit for a while, then restore it

Use this for a load test, or when real users hit the limits. The procedure (raise with
`railway variable set`, restore with `railway config apply --yes`, and the checks) is in
[`catalog-import-railway.md`, "The load script and the raised limits"](catalog-import-railway.md#the-load-script-and-the-raised-limits).
Never restore by deleting the variable: deleting does not redeploy.

#### Real users behind one IP

In Brazil, many people share one public IP (carrier-grade NAT: mobile networks, some home
providers). The limits count per IP, so a whole building can look like one visitor. Watch for:

- HTTP **429** in the API logs: `railway logs --service api --lines 500 --filter "429"`.
- WebSocket close code **1013** in a player's browser. The API logs `WebSocket connection limit
exceeded` when it does that: `railway logs --service api --lines 500 --filter "connection limit"`.

If real users hit them, raise the limits as above, and pin the new values in `.railway/railway.ts`
so a later `config apply` keeps them.

### Railway hard limit

The owner set these in the Railway workspace (Usage page):

- **Hard limit:** US$ 10 a month for compute.
- **Email alert:** US$ 5.

**At the hard limit Railway takes every workload offline**, the database included. The app is down
until the next billing cycle, or until you raise the limit. Railway warns at 75% and 90% of the hard
limit, and again at 100% when it has stopped the workloads
([Railway, Cost Control](https://docs.railway.com/pricing/cost-control#hard-limit)).

To bring it back, raise the limit on the Workspace Usage page or with
`railway usage limit update --hard <dollars>` (the minimum is US$ 10, whole dollars). Railway
redeploys the stopped services by itself once the limit is raised or removed. If that fails for a
service, redeploy it by hand from the deployment's 3-dot menu
([Railway, Cost Control, FAQ](https://docs.railway.com/pricing/cost-control#usage-limits-faq)). Then
check that every service is running. Look at the current usage any time with `railway usage`.

The idle cost of this setup is about US$ 3 a month. The real number after a week of use goes into
"Actual Railway usage" below.

### Load-test numbers

Measured on 2026-11-12 against production. The table, the method and the load script are in
[`catalog-import-railway.md`, "Capacity"](catalog-import-railway.md#capacity). The short version:
about 200–250 reads a second saturate the one `api` vCPU, and memory was never the limit.

### How to scale later

Optimize first: the API CPU is the limit, and one Bun process cannot use more than one vCPU
([Capacity](catalog-import-railway.md#capacity)). Then add replicas, which need shared state. Today
it lives in the memory of the one process: the WebSocket rooms Map
(`server/src/infrastructure/websocket/ws-connection-manager.ts`), the rate-limit counters and the
Better Auth limiter. Share it with PostgreSQL `LISTEN`/`NOTIFY` first and Redis later. A future chat
feature uses the same mechanism.

### Known quirks

- **A deploy stuck at BUILDING.** Fixed with `railway redeploy --service api --from-source`.
- **CI stuck in "queued".** Re-run it, or push again.
- **A redeploy of `api` failed for no clear reason,** and the next one worked. Retry once before you
  debug.

### Actual Railway usage (one week after go-live)

TODO: the coordinator fills this in one week after go-live. Run `railway usage` and
`railway usage projects`, then write the compute cost so far, the cost per service, and whether it
trends above US$ 5 a month.

</details>
