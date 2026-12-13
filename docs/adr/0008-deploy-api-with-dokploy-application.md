---
status: accepted
---

# Deploy the API as a Dokploy Application

This amends [ADR 0007](0007-host-backend-on-hostinger.md). We want a push to protected
`main` to start a release immediately, without polling GitHub or adding a release branch.

1. Run all seven CI jobs on pull requests into `development` and `main`. Both rulesets
   require green checks and prohibit bypass. Only this repository's `development` can
   merge into `main`. CI validates the proposed merge tree. The final merge SHA is built
   and checked in production. Keep manual CI dispatch for diagnostics.
2. The public Git repository is the Application's source. A GitHub push webhook reaches
   Dokploy through a single Cloudflare Tunnel route. Cloudflare restricts delivery to the
   GitHub hook ranges and this repository and hook, and rewrites the path to the private
   Application webhook. Dokploy filters the branch and build inputs. The panel stays on
   Tailscale. GitHub Actions needs no VPS or Dokploy credentials.
3. Dokploy builds the Dockerfile from the repository. Review build changes as production
   changes. PostgreSQL, both tunnel connectors and the two one-off jobs stay in the
   separately installed Compose project. The API reads one host file at runtime.
4. One Swarm replica starts the candidate, migrates and passes database readiness before
   the old task stops. During the short overlap socket state is local to each process.
   Existing sockets reconnect. Keep migrations compatible with both images.
5. Swarm rolls back failures during the update window. On a single node Dokploy reuses
   `:latest`. A late failure can therefore restart the bad image. A local Dokploy schedule
   keeps the last two verified images and pins the service to the last verified one after
   a rollback. This uses local tags, with no registry or additional running service.
   Restoring the database is a separate operation.

The Workers deploy from the same push. Read-only checks verify the site and the live API
revision. GitHub delivery, a successful build and a healthy public API are separate signals.
See the [runbook](../ops/production-runbook.md) for recovery and limitations.
