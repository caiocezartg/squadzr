FROM oven/bun:1.3.8
WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
COPY client/package.json client/
COPY og/package.json og/
COPY server/package.json server/
COPY packages/schemas/package.json packages/schemas/
COPY packages/typescript-config/ packages/typescript-config/
RUN bun install --frozen-lockfile --filter server --production

COPY packages/schemas/src packages/schemas/src
COPY server/tsconfig.json server/
COPY server/drizzle server/drizzle
COPY server/src server/src

# The default is development, whose logger needs `pino-pretty`, a dev dependency this image leaves out.
ENV NODE_ENV=production

# Dokploy clones main with --depth 1. Keep only the validated commit in the image.
RUN --mount=type=bind,target=/source \
    : > /app/revision.env && \
    if grep -qsx 'ref: refs/heads/main' /source/.git/HEAD; then \
      revision=$(cat /source/.git/refs/heads/main) && \
      echo "$revision" | grep -Eq '^[0-9a-f]{40}$' && \
      printf 'SQUADZR_REVISION=%s\n' "$revision" > /app/revision.env; \
    fi

USER bun
WORKDIR /app/server
LABEL app.squadzr.service="api"
CMD ["sh", "-ec", "bun --env-file=/run/secrets/api.env src/interface/scripts/migrate.ts && exec bun --env-file=/run/secrets/api.env --env-file=/app/revision.env src/index.ts"]
