import type { FastifyInstance } from 'fastify'
import { adminRoutes } from './admin.routes'
import { chatRoutes } from './chat.routes'
import { discordRoutes, type DiscordRoutesOptions } from './discord.routes'
import { discordNoticesRoutes } from './discord-notices.routes'
import { healthRoutes } from './health.routes'
import { roomRoutes } from './room.routes'
import { userRoutes } from './user.routes'

export interface RegisterRoutesOptions {
  readonly revision?: string | undefined
  readonly discord?: DiscordRoutesOptions
}

export async function registerRoutes(
  fastify: FastifyInstance,
  options: RegisterRoutesOptions = {}
): Promise<void> {
  await fastify.register(healthRoutes, { revision: options.revision })
  await fastify.register(discordRoutes, options.discord ?? {})
  await fastify.register(discordNoticesRoutes)
  await fastify.register(roomRoutes)
  await fastify.register(chatRoutes)
  await fastify.register(userRoutes)
  await fastify.register(adminRoutes)
}
