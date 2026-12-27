import type { Env } from '@config/env'
import type { Clock } from '@domain/services/clock.interface'
import type { DiscordNoticeSender } from '@domain/services/discord-notice-sender.interface'
import type { Database } from '@infrastructure/database/drizzle'
import { DiscordApiNoticeSender } from '@infrastructure/discord/discord-api-notice-sender'
import { discordInstallUrl } from '@infrastructure/discord/discord-install-url'
import { DrizzleDiscordNoticeSettingsRepository } from '@infrastructure/repositories/drizzle-discord-notice-settings.repository'
import { DrizzleUserRepository } from '@infrastructure/repositories/drizzle-user.repository'
import { DeliverDiscordNoticesUseCase } from '@application/use-cases/discord-notices/deliver-discord-notices.use-case'
import { DisableDiscordNoticesUseCase } from '@application/use-cases/discord-notices/disable-discord-notices.use-case'
import { EnableDiscordNoticesUseCase } from '@application/use-cases/discord-notices/enable-discord-notices.use-case'
import { GetDiscordNoticesStatusUseCase } from '@application/use-cases/discord-notices/get-discord-notices-status.use-case'
import type {
  DiscordNoticesFeature,
  DiscordNoticesLogger,
} from '@application/use-cases/discord-notices/helpers/discord-notices-feature'
import { UpdateDiscordNoticesLocaleUseCase } from '@application/use-cases/discord-notices/update-discord-notices-locale.use-case'
import { DiscordNoticesController } from '@interface/controllers/discord-notices.controller'

type DiscordNoticesEnv = Pick<
  Env,
  | 'CORS_ORIGIN'
  | 'DISCORD_BOT_TOKEN'
  | 'DISCORD_CLIENT_ID'
  | 'DISCORD_CLIENT_SECRET'
  | 'DISCORD_NOTICES_ENABLED'
>

/**
 * Discord Notices as the environment configures them, or `null` when it does not: they need the switch and
 * the bot token, since the token alone may only be there for the invite lookup. `sender` replaces Discord.
 */
export function createDiscordNoticesFeature(
  env: DiscordNoticesEnv,
  sender?: DiscordNoticeSender
): DiscordNoticesFeature | null {
  if (!env.DISCORD_NOTICES_ENABLED || env.DISCORD_BOT_TOKEN === undefined) return null

  // Discord completes an install only when the exchange names the very redirect the install URL carried.
  const redirectUri = `${env.CORS_ORIGIN}/settings`
  return {
    installUrl: discordInstallUrl({ clientId: env.DISCORD_CLIENT_ID, redirectUri }),
    sender:
      sender ??
      new DiscordApiNoticeSender({
        botToken: env.DISCORD_BOT_TOKEN,
        clientId: env.DISCORD_CLIENT_ID,
        clientSecret: env.DISCORD_CLIENT_SECRET,
        redirectUri,
        appUrl: env.CORS_ORIGIN,
      }),
  }
}

export function createDeliverDiscordNoticesUseCase(
  db: Database,
  clock: Clock,
  feature: DiscordNoticesFeature | null,
  logger: DiscordNoticesLogger
): DeliverDiscordNoticesUseCase {
  return new DeliverDiscordNoticesUseCase(
    new DrizzleDiscordNoticeSettingsRepository(db, clock),
    feature,
    logger
  )
}

export function createDiscordNoticesController(
  db: Database,
  clock: Clock,
  feature: DiscordNoticesFeature | null,
  logger: DiscordNoticesLogger
): DiscordNoticesController {
  const settings = new DrizzleDiscordNoticeSettingsRepository(db, clock)

  return new DiscordNoticesController({
    getDiscordNoticesStatusUseCase: new GetDiscordNoticesStatusUseCase(settings, feature),
    enableDiscordNoticesUseCase: new EnableDiscordNoticesUseCase(
      settings,
      new DrizzleUserRepository(db),
      feature,
      logger
    ),
    disableDiscordNoticesUseCase: new DisableDiscordNoticesUseCase(settings),
    updateDiscordNoticesLocaleUseCase: new UpdateDiscordNoticesLocaleUseCase(settings),
  })
}
