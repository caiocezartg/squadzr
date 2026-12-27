import type { Locale } from '@squadzr/schemas'
import type { IDiscordNoticeSettingsRepository } from '@domain/repositories/discord-notice-settings.repository'

export interface UpdateDiscordNoticesLocaleInput {
  readonly userId: string
  readonly locale: Locale
}

export interface IUpdateDiscordNoticesLocaleUseCase {
  execute(input: UpdateDiscordNoticesLocaleInput): Promise<void>
}

/** Follows the language the person reads the app in. Does nothing when their notices are off. */
export class UpdateDiscordNoticesLocaleUseCase implements IUpdateDiscordNoticesLocaleUseCase {
  constructor(private readonly settings: IDiscordNoticeSettingsRepository) {}

  async execute({ userId, locale }: UpdateDiscordNoticesLocaleInput): Promise<void> {
    await this.settings.updateLocale(userId, locale)
  }
}
