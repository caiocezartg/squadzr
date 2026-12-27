import { and, eq, inArray } from 'drizzle-orm'
import type { DiscordNoticesDisabledReason, Locale } from '@squadzr/schemas'
import type { DiscordNoticeSettings } from '@domain/entities/discord-notice-settings.entity'
import type {
  EnableDiscordNoticesData,
  IDiscordNoticeSettingsRepository,
} from '@domain/repositories/discord-notice-settings.repository'
import type { Clock } from '@domain/services/clock.interface'
import type { Database } from '@infrastructure/database/drizzle'
import { discordNoticeSettings } from '@infrastructure/database/schema/discord-notice-settings'

/** The person's row while their notices are on: the only state turning off or changing language acts on. */
const enabledRowOf = (userId: string) =>
  and(eq(discordNoticeSettings.userId, userId), eq(discordNoticeSettings.enabled, true))

export class DrizzleDiscordNoticeSettingsRepository implements IDiscordNoticeSettingsRepository {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock
  ) {}

  async findByUserId(userId: string): Promise<DiscordNoticeSettings | null> {
    const [row] = await this.db
      .select()
      .from(discordNoticeSettings)
      .where(eq(discordNoticeSettings.userId, userId))
      .limit(1)
    return row ?? null
  }

  async findEnabled(userIds: string[]): Promise<DiscordNoticeSettings[]> {
    if (userIds.length === 0) return []
    return this.db
      .select()
      .from(discordNoticeSettings)
      .where(
        and(inArray(discordNoticeSettings.userId, userIds), eq(discordNoticeSettings.enabled, true))
      )
  }

  async enable({
    userId,
    locale,
    dmChannelId,
  }: EnableDiscordNoticesData): Promise<DiscordNoticeSettings> {
    const settings: DiscordNoticeSettings = {
      userId,
      enabled: true,
      locale,
      dmChannelId,
      disabledAt: null,
      disabledReason: null,
    }
    await this.db
      .insert(discordNoticeSettings)
      .values(settings)
      .onConflictDoUpdate({ target: discordNoticeSettings.userId, set: settings })
    return settings
  }

  async disable(userId: string, reason: DiscordNoticesDisabledReason): Promise<void> {
    await this.db
      .update(discordNoticeSettings)
      .set({ enabled: false, disabledAt: this.clock.now(), disabledReason: reason })
      .where(enabledRowOf(userId))
  }

  async updateLocale(userId: string, locale: Locale): Promise<void> {
    await this.db.update(discordNoticeSettings).set({ locale }).where(enabledRowOf(userId))
  }
}
