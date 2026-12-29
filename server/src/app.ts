import Fastify, {
  type FastifyInstance,
  type FastifyLoggerOptions,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import websocket from '@fastify/websocket'
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod'
import { WS_MAX_PAYLOAD_BYTES } from '@squadzr/schemas/ws'
import type { Env } from '@config/env'
import type { Clock } from '@domain/services/clock.interface'
import type { IGameCatalogSource } from '@domain/services/game-catalog-source.interface'
import type { DiscordInvitePreviewProvider } from '@domain/services/discord-invite-preview-provider.interface'
import type { DiscordNoticeSender } from '@domain/services/discord-notice-sender.interface'
import { SystemClock } from '@infrastructure/services/system-clock'
import errorHandlerPlugin from '@infrastructure/plugins/error-handler.plugin'
import responseCachingPlugin from '@infrastructure/plugins/response-caching.plugin'
import edgeGuardPlugin from '@infrastructure/plugins/edge-guard.plugin'
import requestLogPlugin from '@infrastructure/plugins/request-log.plugin'
import requestRateLimitPlugin from '@infrastructure/plugins/request-rate-limit.plugin'
import originGuardPlugin from '@infrastructure/plugins/origin-guard.plugin'
import databasePlugin from '@infrastructure/plugins/database.plugin'
import authPlugin from '@infrastructure/plugins/auth.plugin'
import swaggerPlugin from '@infrastructure/plugins/swagger.plugin'
import wsPlugin from '@infrastructure/websocket/ws.plugin'
import roomCleanupPlugin from '@infrastructure/plugins/room-cleanup.plugin'
import activitySamplerPlugin from '@infrastructure/plugins/activity-sampler.plugin'
import discordNoticesPlugin from '@infrastructure/plugins/discord-notices.plugin'
import catalogImportExecutorPlugin from '@infrastructure/plugins/catalog-import-executor.plugin'
import type { DiscordInviteRateLimit } from '@interface/routes/discord.routes'
import { registerRoutes } from '@interface/routes'
import { createDiscordInvitePreviews } from '@interface/factories/discord-preview.factory'
import {
  createDeliverDiscordNoticesUseCase,
  createDiscordNoticesFeature,
} from '@interface/factories/discord-notices.factory'
import { createRunActivitySampleUseCase } from '@interface/factories/activity-sampler.factory'
import { createRealtime } from '@interface/factories/realtime.factory'
import { createRoomCleanupUseCase } from '@interface/factories/room-cleanup.factory'
import {
  createApiGameCatalogSource,
  createCatalogImportExecutor,
} from '@interface/factories/catalog-import.factory'

declare module 'fastify' {
  interface FastifyInstance {
    /** Injected lifecycle clock: every expiration/limit decision reads it. */
    clock: Clock
    /** The cached source of the Discord server behind a Ready Squad's invite. */
    discordPreviews: DiscordInvitePreviewProvider
  }
}

export interface BuildAppOptions {
  env: Env
  /** Overrides the environment-derived logger (log-capture tests pass their own). */
  logger?: FastifyServerOptions['logger']
  /** Overrides the system clock; tests inject a fixed clock for exact instants. */
  clock?: Clock
  /** Replaces Discord's public invite endpoint; tests inject a stub so none of them reaches the network. */
  discordPreviews?: DiscordInvitePreviewProvider
  /**
   * Replaces the sender of Discord Notices; tests inject a fake so none reaches Discord. The environment
   * still decides whether this server sends any.
   */
  discordNoticeSender?: DiscordNoticeSender
  /** Replaces the limit on the Discord invite check; tests shrink its window so none of them waits a minute. */
  discordInviteRateLimit?: DiscordInviteRateLimit
  /**
   * Replaces the IGDB source built from the environment; tests inject a fake so none reaches IGDB. Without
   * it and without IGDB credentials the manual Catalog Import is unavailable (503).
   */
  catalogSource?: IGameCatalogSource
}

/**
 * Drops the query string so secrets (the OAuth `code`) never reach the log through a line that logs `req`
 * (the request log itself is `requestLogPlugin`). Otherwise mirrors Fastify's default `req` serializer
 * field for field.
 */
function serializeRequestUrl(req: FastifyRequest): {
  method?: string
  url?: string
  version?: string
  host?: string
  remoteAddress?: string
  remotePort?: number
  [key: string]: unknown
} {
  const params = req.url.indexOf('?')
  // A socket-less request (the in-memory `injectWS` upgrade) has no peer address:
  // `req.ip` throws without a socket, and `req.host` reads `req.ip` under trustProxy.
  const socket = req.socket
  return {
    method: req.method,
    url: params === -1 ? req.url : req.url.slice(0, params),
    version: req.headers['accept-version'] as string | undefined,
    host: socket ? req.host : undefined,
    remoteAddress: socket ? req.ip : undefined,
    remotePort: socket ? socket.remotePort : undefined,
  }
}

/**
 * Fastify merges these over its default serializers (pino-http style). Log-capture
 * test servers reuse them, so their request logs go through the production serializer.
 */
export const requestLogSerializers = { req: serializeRequestUrl }

export function defaultLogger(env: Env): FastifyLoggerOptions {
  return {
    level: env.LOG_LEVEL,
    ...(env.NODE_ENV !== 'production' && {
      transport: {
        target: 'pino-pretty',
        options: { colorize: true },
      },
    }),
    serializers: requestLogSerializers,
  }
}

// Fastify stops routing new requests before preClose. Wait only for ordinary HTTP
// responses here, since upgrades are drained separately by the WebSocket plugin.
function drainHttpRequests(fastify: FastifyInstance): void {
  const pending = new Set<Promise<void>>()
  fastify.server.on('request', (request, response) => {
    const { promise, resolve } = Promise.withResolvers<void>()
    pending.add(promise)
    const finish = () => {
      pending.delete(promise)
      resolve()
    }
    // Bun can emit only the request's aborted event when the peer disconnects.
    request.once('aborted', finish)
    response.once('close', finish)
  })
  fastify.addHook('preClose', async () => {
    await Promise.all(pending)
  })
}

/**
 * Composition root: builds a fully wired Fastify instance without listening.
 * Every instance owns its database pool, WebSocket server and timers, and
 * releases all of them on `app.close()`.
 */
export async function buildApp({
  env,
  logger,
  clock,
  discordPreviews,
  discordNoticeSender,
  discordInviteRateLimit,
  catalogSource,
}: BuildAppOptions): Promise<FastifyInstance> {
  const fastify = Fastify({
    // Bun 1.3.8 can leave HTTP close pending after a server-initiated WebSocket
    // close. Release the remaining connections only after the preClose hooks drain.
    forceCloseConnections: true,
    trustProxy: env.TRUST_PROXY_HOPS === 0 ? false : env.TRUST_PROXY_HOPS,
    // The router refuses a longer parameter (404) before a route schema sees it, which
    // would hide the schemas' own bounds (a user id is at most 255 characters).
    routerOptions: { maxParamLength: 512 },
    logger: logger ?? defaultLogger(env),
    // `requestLogPlugin` writes one line per request instead of Fastify's two.
    disableRequestLogging: true,
  })

  drainHttpRequests(fastify)
  fastify.decorate('clock', clock ?? new SystemClock())
  fastify.decorate(
    'discordPreviews',
    discordPreviews ??
      createDiscordInvitePreviews(fastify.clock, {
        ...(env.DISCORD_BOT_TOKEN === undefined ? {} : { botToken: env.DISCORD_BOT_TOKEN }),
        logger: fastify.log,
      })
  )

  // Route schemas validate and serialize all HTTP input and output: set them before any route.
  fastify.setValidatorCompiler(validatorCompiler)
  fastify.setSerializerCompiler(serializerCompiler)

  await fastify.register(requestLogPlugin)
  await fastify.register(errorHandlerPlugin, { config: env })

  await fastify.register(responseCachingPlugin)

  // A request that did not come through the edge gets nothing, not even a CORS answer.
  await fastify.register(edgeGuardPlugin, { token: env.EDGE_AUTH_TOKEN })

  await fastify.register(cors, {
    origin: env.CORS_ORIGIN,
    credentials: true,
    // The browser app lives on another origin: without this it cannot read how long a 429 asks it to wait.
    exposedHeaders: ['Retry-After'],
  })

  // CORS keeps another site from reading an answer, not from sending a cookie-bearing request: the guard
  // refuses every change of state and every WebSocket another site starts.
  await fastify.register(originGuardPlugin, {
    allowedOrigins: [env.CORS_ORIGIN, env.BETTER_AUTH_URL],
  })

  await fastify.register(helmet, {
    contentSecurityPolicy: env.NODE_ENV === 'production',
  })

  // After the edge guard, which sets the address the limit counts.
  await fastify.register(requestRateLimitPlugin, {
    max: env.RATE_LIMIT_MAX,
    windowMs: env.RATE_LIMIT_WINDOW_MS,
  })

  await fastify.register(websocket, {
    // Start the closing handshakes, then advance to realtime.shutdown exactly
    // once. A peer that never acknowledges the close must not block the drain.
    preClose(done) {
      const server = fastify.websocketServer
      for (const client of server.clients) client.close()
      server.close()
      done()
    },
    options: {
      maxPayload: WS_MAX_PAYLOAD_BYTES,
    },
  })

  // The API reference maps every route and schema: served while developing, never in production.
  if (env.NODE_ENV !== 'production') await fastify.register(swaggerPlugin)
  await fastify.register(databasePlugin, { connectionString: env.DATABASE_URL })
  await fastify.register(authPlugin, { config: env })
  await fastify.register(wsPlugin, {
    realtime: createRealtime(fastify.db, fastify.clock, fastify.log),
    limits: {
      upgradesPerMinute: env.WS_UPGRADES_PER_MINUTE,
      connectionsPerAddress: env.WS_MAX_CONNECTIONS_PER_IP,
    },
  })
  const discordNotices = createDiscordNoticesFeature(env, discordNoticeSender)
  await fastify.register(discordNoticesPlugin, {
    feature: discordNotices,
    deliver: createDeliverDiscordNoticesUseCase(
      fastify.db,
      fastify.clock,
      discordNotices,
      fastify.log
    ),
  })
  await fastify.register(roomCleanupPlugin, {
    deleteExpiredRoomsUseCase: createRoomCleanupUseCase(fastify.db, fastify.clock),
  })
  await fastify.register(activitySamplerPlugin, {
    runActivitySampleUseCase: createRunActivitySampleUseCase(
      fastify.db,
      fastify.clock,
      fastify.realtime.manager
    ),
  })
  const manualImportSource =
    catalogSource ??
    createApiGameCatalogSource(env, fastify.clock, (chart, error) =>
      fastify.log.warn({ err: error, chart }, 'Catalog Import goes on without a popularity chart')
    )
  await fastify.register(catalogImportExecutorPlugin, {
    executor: manualImportSource
      ? createCatalogImportExecutor(fastify.db, fastify.clock, manualImportSource, fastify.log)
      : null,
  })
  await registerRoutes(fastify, {
    revision: env.SQUADZR_REVISION,
    discord: { rateLimit: discordInviteRateLimit },
  })

  return fastify
}
