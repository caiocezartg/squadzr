---
status: accepted
---

# Run the backend and PostgreSQL on Hostinger

[ADR 0008](0008-deploy-api-with-dokploy-application.md) updates the service boundary and delivery
mechanism in points 1 and 3.

On 2026-12-11 we moved production to one KVM2 VPS. This amends the backend parts of
[ADR 0006](0006-host-on-cloudflare-workers-and-railway.md). The two Cloudflare Workers, public
hostnames, cookie scope, edge authentication, client address handling and rate limits stay in place.

1. Dokploy manages one Compose project under `/home/projects/squadzr`. The API keeps the
   WebSocket rooms and limit counters in one process. PostgreSQL 16 uses persistent local storage
   on an internal network. The catalog import and backup run as short-lived containers.
2. Two connectors on the VPS serve a dedicated Cloudflare Tunnel. Docker publishes no application
   or database ports. The administration panel is reachable through Tailscale with HTTPS.
3. After a promotion to `main`, the VPS checks the CI result for that exact push and builds
   the backend from its commit. This keeps deployment credentials off GitHub. Infrastructure
   changes are reviewed and installed separately. The Workers retain their existing workflow.
4. Railway stays running temporarily with a separate tunnel, database and R2 backup prefix.
   Hostinger is the only live writer. A return to Railway requires a new data transfer.

## Consequences

The operator owns host updates, database recovery and disk capacity. Both connectors share
the same machine. Losing the machine takes down the backend until it is restored. A normal
release briefly restarts the API and clients reconnect. Migrations must remain compatible
with the previous image for application rollback to work. Daily dumps in private R2 storage
support recovery independently of the VPS. See the [production runbook](../ops/production-runbook.md).
