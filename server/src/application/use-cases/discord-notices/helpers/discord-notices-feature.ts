import type { DiscordNoticeSender } from '@domain/services/discord-notice-sender.interface'

/** What a server that sends Discord Notices has. A server that sends none has `null` in its place. */
export interface DiscordNoticesFeature {
  readonly sender: DiscordNoticeSender
  /** Where a person adds the bot to their Discord account. */
  readonly installUrl: string
}

/** The part of a logger these use cases use; Fastify's logger fits. */
export interface DiscordNoticesLogger {
  info(details: Record<string, unknown>, message: string): void
  warn(details: Record<string, unknown>, message: string): void
  error(details: Record<string, unknown>, message: string): void
}
