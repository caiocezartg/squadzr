import type { DiscordNoticesDisabledReason, Locale } from '@squadzr/schemas'

/** One person's Discord Notices, from the first time they turned them on. */
export interface DiscordNoticeSettings {
  readonly userId: string
  readonly enabled: boolean
  /** The language their notices are written in. */
  readonly locale: Locale
  /** The Discord direct message channel between the bot and the person. */
  readonly dmChannelId: string
  /** When and why notices were turned off; both `null` while they are on. */
  readonly disabledAt: Date | null
  readonly disabledReason: DiscordNoticesDisabledReason | null
}
