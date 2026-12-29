import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  discordNoticesLocaleInputSchema,
  discordNoticesStatusSchema,
  enableDiscordNoticesInputSchema,
  errorResponseSchema as errorResponse,
} from '@squadzr/schemas'
import { requireAuth } from '@interface/hooks/auth.hook'
import { createUserRateLimit } from '@interface/hooks/user-rate-limit.hook'
import { createDiscordNoticesController } from '@interface/factories/discord-notices.factory'

/** Turning notices on makes Discord calls: enough for a few tries at fixing a refusal, far below a loop. */
const ENABLE_RATE_LIMIT = { max: 5, timeWindowMs: 10 * 60_000 }

export async function discordNoticesRoutes(fastify: FastifyInstance): Promise<void> {
  const app = fastify.withTypeProvider<ZodTypeProvider>()
  const controller = createDiscordNoticesController(
    fastify.db,
    fastify.clock,
    fastify.discordNotices.feature,
    fastify.log
  )
  const limitPerUser = createUserRateLimit(fastify, ENABLE_RATE_LIMIT)

  app.get('/api/discord-notices', {
    schema: {
      tags: ['Discord'],
      summary: 'Read the Discord Notices of the current user',
      description:
        'Says whether this server sends Discord Notices (`available`), whether the user gets them, why they are off (`user` when the user turned them off, `refused` when Discord refused a message, `null` when they were never on) and where to add the bot (`installUrl`, to which the client appends its own `state`). Requires authentication.',
      security: [{ session: [] }],
      response: { 200: discordNoticesStatusSchema, 401: errorResponse },
    },
    preHandler: requireAuth,
    handler: controller.status.bind(controller),
  })

  app.post('/api/discord-notices', {
    schema: {
      tags: ['Discord'],
      summary: 'Turn Discord Notices on',
      description:
        'Sends a confirmation message to the Discord account the user signs in with, in the given locale, and turns notices on only if Discord delivers it. After an install the body carries the `code` Discord returned, which the server exchanges first; turning notices back on sends none. When they are already on it returns the current state and sends nothing. A refused code is 422 `INVALID_DISCORD_CODE`, a refused message 422 `DISCORD_DM_REFUSED`, a Discord that cannot be asked 503 `DISCORD_UNAVAILABLE` (with `retryAfterMs` when Discord gave one) and a server that sends no notices 503 `DISCORD_NOTICES_UNAVAILABLE`. Requires authentication. Each user may make 5 calls per 10 minutes; beyond that it answers 429 `RATE_LIMITED` with `retryAfterMs`.',
      security: [{ session: [] }],
      body: enableDiscordNoticesInputSchema,
      response: {
        200: discordNoticesStatusSchema,
        400: errorResponse,
        401: errorResponse,
        404: errorResponse,
        422: errorResponse,
        429: errorResponse,
        503: errorResponse,
      },
    },
    preHandler: [requireAuth, limitPerUser],
    handler: controller.enable.bind(controller),
  })

  app.delete('/api/discord-notices', {
    schema: {
      tags: ['Discord'],
      summary: 'Turn Discord Notices off',
      description:
        'Stops the messages. The bot stays on the Discord account until the user removes it there. Requires authentication.',
      security: [{ session: [] }],
      response: { 204: z.null(), 401: errorResponse },
    },
    preHandler: requireAuth,
    handler: controller.disable.bind(controller),
  })

  app.put('/api/discord-notices/locale', {
    schema: {
      tags: ['Discord'],
      summary: 'Change the language of Discord Notices',
      description: 'Does nothing when notices are off. Requires authentication.',
      security: [{ session: [] }],
      body: discordNoticesLocaleInputSchema,
      response: { 204: z.null(), 400: errorResponse, 401: errorResponse },
    },
    preHandler: requireAuth,
    handler: controller.updateLocale.bind(controller),
  })
}
