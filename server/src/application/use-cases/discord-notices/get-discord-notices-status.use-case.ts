import type { DiscordNoticesStatusDto } from '@squadzr/schemas'
import type { IDiscordNoticeSettingsRepository } from '@domain/repositories/discord-notice-settings.repository'
import type { DiscordNoticesFeature } from './helpers/discord-notices-feature'
import { toDiscordNoticesStatus } from './helpers/discord-notices-status'

export interface GetDiscordNoticesStatusInput {
  readonly userId: string
}

export interface IGetDiscordNoticesStatusUseCase {
  execute(input: GetDiscordNoticesStatusInput): Promise<DiscordNoticesStatusDto>
}

/** Whether this server sends Discord Notices, and whether this person gets them. */
export class GetDiscordNoticesStatusUseCase implements IGetDiscordNoticesStatusUseCase {
  constructor(
    private readonly settings: IDiscordNoticeSettingsRepository,
    private readonly feature: DiscordNoticesFeature | null
  ) {}

  async execute({ userId }: GetDiscordNoticesStatusInput): Promise<DiscordNoticesStatusDto> {
    if (!this.feature) return toDiscordNoticesStatus(null, null)
    return toDiscordNoticesStatus(this.feature, await this.settings.findByUserId(userId))
  }
}
