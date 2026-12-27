import type { IDiscordNoticeSettingsRepository } from '@domain/repositories/discord-notice-settings.repository'

export interface DisableDiscordNoticesInput {
  readonly userId: string
}

export interface IDisableDiscordNoticesUseCase {
  execute(input: DisableDiscordNoticesInput): Promise<void>
}

/** Turns a person's notices off at their request. It works on a server that sends none, too. */
export class DisableDiscordNoticesUseCase implements IDisableDiscordNoticesUseCase {
  constructor(private readonly settings: IDiscordNoticeSettingsRepository) {}

  async execute({ userId }: DisableDiscordNoticesInput): Promise<void> {
    await this.settings.disable(userId, 'user')
  }
}
