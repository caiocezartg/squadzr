import type { FastifyInstance } from 'fastify'
import fp from 'fastify-plugin'
import type {
  DeliverDiscordNoticesUseCase,
  IDeliverDiscordNoticesUseCase,
} from '@application/use-cases/discord-notices/deliver-discord-notices.use-case'
import type { DiscordNoticesFeature } from '@application/use-cases/discord-notices/helpers/discord-notices-feature'

declare module 'fastify' {
  interface FastifyInstance {
    discordNotices: {
      /** `null` when this server sends no Discord Notices. */
      readonly feature: DiscordNoticesFeature | null
      /** The app's one delivery use case: it tracks what is in progress, for the shutdown to wait for. */
      readonly deliver: IDeliverDiscordNoticesUseCase
    }
  }
}

/** How long a closing server waits for the deliveries in progress. */
const DRAIN_TIMEOUT_MS = 5_000

export interface DiscordNoticesPluginOptions {
  readonly feature: DiscordNoticesFeature | null
  /** Built by the composition root. */
  readonly deliver: DeliverDiscordNoticesUseCase
}

/**
 * Shares Discord Notices with the routes and drains them on shutdown. The drain runs in `preClose`, after
 * the one that waits for the HTTP requests in progress (which may still start a delivery) and before the
 * database pool closes in `onClose`.
 */
async function discordNoticesPlugin(
  fastify: FastifyInstance,
  { feature, deliver }: DiscordNoticesPluginOptions
): Promise<void> {
  fastify.decorate('discordNotices', { feature, deliver })
  fastify.addHook('preClose', async () => {
    await deliver.drain(DRAIN_TIMEOUT_MS)
  })
}

export default fp(discordNoticesPlugin, {
  name: 'discord-notices',
  dependencies: ['database'],
})
