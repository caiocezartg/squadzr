import type { DiscordNoticesStatusDto, Locale } from '@squadzr/schemas'
import type { IDiscordNoticeSettingsRepository } from '@domain/repositories/discord-notice-settings.repository'
import type { IUserRepository } from '@domain/repositories/user.repository'
import type {
  DiscordInstallOutcome,
  DiscordNoticeOutcome,
  DiscordNoticeSender,
} from '@domain/services/discord-notice-sender.interface'
import {
  DiscordDmRefusedError,
  DiscordNoticesUnavailableError,
  DiscordUnavailableError,
  InvalidDiscordCodeError,
  UserNotFoundError,
} from '@application/errors'
import type { DiscordNoticesFeature, DiscordNoticesLogger } from './helpers/discord-notices-feature'
import { toDiscordNoticesStatus } from './helpers/discord-notices-status'

export interface EnableDiscordNoticesUseCaseInput {
  readonly userId: string
  readonly locale: Locale
  /** What Discord returned after an install; absent when notices are turned back on. */
  readonly code?: string
}

export interface IEnableDiscordNoticesUseCase {
  execute(input: EnableDiscordNoticesUseCaseInput): Promise<DiscordNoticesStatusDto>
}

/**
 * Turns a person's notices on, which only a delivered confirmation message does. The message goes to the
 * Discord account they sign in with, so an install on another account is refused by Discord itself.
 */
export class EnableDiscordNoticesUseCase implements IEnableDiscordNoticesUseCase {
  constructor(
    private readonly settings: IDiscordNoticeSettingsRepository,
    private readonly users: IUserRepository,
    private readonly feature: DiscordNoticesFeature | null,
    private readonly logger: DiscordNoticesLogger
  ) {}

  async execute(input: EnableDiscordNoticesUseCaseInput): Promise<DiscordNoticesStatusDto> {
    const { userId, locale, code } = input
    if (!this.feature) throw new DiscordNoticesUnavailableError()

    const current = await this.settings.findByUserId(userId)
    if (current?.enabled) return toDiscordNoticesStatus(this.feature, current)

    // Read before the code is spent: it works once.
    const discordUserId = await this.users.findDiscordAccountId(userId)
    if (!discordUserId) throw new DiscordNoticesUnavailableError()

    const { sender } = this.feature
    if (code !== undefined) await this.completeInstall(sender, code)
    const dmChannelId = await this.confirm(sender, discordUserId, locale)

    const enabled = await this.settings.enable({ userId, locale, dmChannelId })
    if (!enabled) throw new UserNotFoundError(userId)
    return toDiscordNoticesStatus(this.feature, enabled)
  }

  private async completeInstall(sender: DiscordNoticeSender, code: string): Promise<void> {
    const outcome = await sender.completeInstall(code)
    if (outcome.kind === 'completed') return

    this.logFailure('install', outcome)
    if (outcome.kind === 'invalid_code') throw new InvalidDiscordCodeError()
    throw new DiscordUnavailableError(retryAfterMsOf(outcome))
  }

  /** Sends the confirmation and returns the channel it was delivered to. */
  private async confirm(
    sender: DiscordNoticeSender,
    discordUserId: string,
    locale: Locale
  ): Promise<string> {
    const outcome = await sender.send({ discordUserId }, { type: 'notices_enabled' }, locale)
    if (outcome.kind === 'delivered') return outcome.dmChannelId

    this.logFailure('confirmation', outcome)
    if (outcome.kind === 'refused') throw new DiscordDmRefusedError()
    throw new DiscordUnavailableError(retryAfterMsOf(outcome))
  }

  /** An outcome carries only Discord's own numbers, so it is safe to log whole. */
  private logFailure(
    step: 'install' | 'confirmation',
    { kind, ...details }: DiscordInstallOutcome | DiscordNoticeOutcome
  ): void {
    this.logger.warn({ step, outcome: kind, ...details }, 'Discord notices were not turned on')
  }
}

function retryAfterMsOf(outcome: DiscordInstallOutcome | DiscordNoticeOutcome): number | undefined {
  return outcome.kind === 'rate_limited' ? outcome.retryAfterMs : undefined
}
