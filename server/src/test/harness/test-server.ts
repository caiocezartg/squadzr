import type { FastifyInstance, FastifyServerOptions } from 'fastify'
import { inject } from 'vitest'
import { buildApp } from '@/app'
import type { Clock } from '@domain/services/clock.interface'
import type { IGameCatalogSource } from '@domain/services/game-catalog-source.interface'
import type { DiscordInvitePreviewProvider } from '@domain/services/discord-invite-preview-provider.interface'
import type { DiscordNoticeSender } from '@domain/services/discord-notice-sender.interface'
import type { DiscordInviteRateLimit } from '@interface/routes/discord.routes'
import { parseEnv, type Env } from '@config/env'
import { createIsolatedDatabase } from './postgres'

/** Every invite exists with a voice channel: no network, and the create-time check passes. */
export const KNOWN_INVITES: DiscordInvitePreviewProvider = {
  fetch: () =>
    Promise.resolve({
      kind: 'found',
      preview: {
        name: 'Squadzr Test Server',
        iconUrl: null,
        backdropUrl: null,
        memberCount: 42,
        onlineCount: 7,
        expiresAt: null,
        channel: { id: '1234567890123456', name: 'Squad call', kind: 'voice' },
      },
    }),
}

/** Better Auth secret of every test server; session cookies in tests are signed with it. */
export const TEST_AUTH_SECRET = 'integration-test-secret-with-32-plus-chars'

/** What turns Discord Notices on in a test server, next to a fake sender. */
export const DISCORD_NOTICES_ENV = {
  DISCORD_NOTICES_ENABLED: true,
  DISCORD_BOT_TOKEN: 'integration-test-bot-token',
} satisfies Partial<Env>

export interface TestServer {
  app: FastifyInstance
  databaseUrl: string
  /** Closes Fastify (WebSockets, timers, pool) and drops the test's database. */
  close: () => Promise<void>
}

export interface BuildTestServerOptions {
  /** Injects a deterministic clock; defaults to the production system clock. */
  clock?: Clock
  /** Replaces Discord's invite endpoint, which no test reaches. Defaults to a server that knows every invite. */
  discordPreviews?: DiscordInvitePreviewProvider
  /** Replaces Discord for Discord Notices, which still need `DISCORD_NOTICES_ENV` to be on. */
  discordNoticeSender?: DiscordNoticeSender
  /** Replaces the limit on the Discord invite check, so a test can shrink its window. */
  discordInviteRateLimit?: DiscordInviteRateLimit
  /** For tests that read request logs; the default stays quiet. */
  logger?: FastifyServerOptions['logger']
  /** Omitted, the server has no Catalog Import source and answers 503. */
  catalogSource?: IGameCatalogSource
}

export function createTestEnv(overrides: Partial<Env> & Pick<Env, 'DATABASE_URL'>): Env {
  return parseEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'fatal',
    BETTER_AUTH_SECRET: TEST_AUTH_SECRET,
    BETTER_AUTH_URL: 'http://localhost:3000',
    CORS_ORIGIN: 'http://localhost:5173',
    DISCORD_CLIENT_ID: 'integration-test-client-id',
    DISCORD_CLIENT_SECRET: 'integration-test-client-secret',
    // Every test comes from the same address: the abuse limits are off unless a test turns one on.
    RATE_LIMIT_MAX: '0',
    WS_UPGRADES_PER_MINUTE: '0',
    WS_MAX_CONNECTIONS_PER_IP: '0',
    ...Object.fromEntries(Object.entries(overrides).map(([key, value]) => [key, String(value)])),
  })
}

/** A ready, non-listening server on its own migrated database. */
export async function buildTestServer(
  overrides: Partial<Env> = {},
  options: BuildTestServerOptions = {}
): Promise<TestServer> {
  const database = await createIsolatedDatabase(inject('postgres'))
  const env = createTestEnv({ ...overrides, DATABASE_URL: database.url })

  let app: FastifyInstance | undefined
  try {
    app = await buildApp({
      env,
      logger: options.logger,
      clock: options.clock,
      discordPreviews: options.discordPreviews ?? KNOWN_INVITES,
      discordNoticeSender: options.discordNoticeSender,
      discordInviteRateLimit: options.discordInviteRateLimit,
      catalogSource: options.catalogSource,
    })
    await app.ready()
  } catch (error) {
    await app?.close()
    await database.drop()
    throw error
  }

  const ready = app
  return {
    app: ready,
    databaseUrl: database.url,
    close: async () => {
      await ready.close()
      await database.drop()
    },
  }
}
