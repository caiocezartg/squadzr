import type { DiscordNoticesStatusDto } from '@squadzr/schemas'
import type { DiscordNoticeSettings } from '@domain/entities/discord-notice-settings.entity'
import type { DiscordNoticesFeature } from './discord-notices-feature'

const UNAVAILABLE: DiscordNoticesStatusDto = {
  available: false,
  enabled: false,
  disabledReason: null,
  installUrl: null,
}

/** What the person reads about their notices. A server that sends none says only that. */
export function toDiscordNoticesStatus(
  feature: DiscordNoticesFeature | null,
  settings: DiscordNoticeSettings | null
): DiscordNoticesStatusDto {
  if (!feature) return UNAVAILABLE

  return {
    available: true,
    enabled: settings?.enabled ?? false,
    disabledReason: settings?.disabledReason ?? null,
    installUrl: feature.installUrl,
  }
}
