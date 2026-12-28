import type { DiscordNoticesDisabledReason, Locale } from '@squadzr/schemas'
import type { DiscordNoticeSettings } from '@domain/entities/discord-notice-settings.entity'

export interface EnableDiscordNoticesData {
  readonly userId: string
  readonly locale: Locale
  readonly dmChannelId: string
}

export interface IDiscordNoticeSettingsRepository {
  /** `null` for a person who never turned notices on. */
  findByUserId(userId: string): Promise<DiscordNoticeSettings | null>
  /** The settings of the people among `userIds` whose notices are on. */
  findEnabled(userIds: string[]): Promise<DiscordNoticeSettings[]>
  /**
   * Turns notices on, clearing when and why they were last turned off. `null`, with nothing stored, when
   * the person's account was deleted.
   */
  enable(data: EnableDiscordNoticesData): Promise<DiscordNoticeSettings | null>
  /** Turns notices off. Changes nothing when they are already off, so the first reason stays. */
  disable(userId: string, reason: DiscordNoticesDisabledReason): Promise<void>
  /** Changes the language. Changes nothing when notices are off. */
  updateLocale(userId: string, locale: Locale): Promise<void>
}
