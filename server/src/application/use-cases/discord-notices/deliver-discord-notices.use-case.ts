import type { DiscordNoticeSettings } from '@domain/entities/discord-notice-settings.entity'
import type { UserNotification } from '@domain/entities/user-notification.entity'
import type { IDiscordNoticeSettingsRepository } from '@domain/repositories/discord-notice-settings.repository'
import type {
  DiscordNotice,
  DiscordNoticeOutcome,
  DiscordNoticeSender,
} from '@domain/services/discord-notice-sender.interface'
import type { DiscordNoticesFeature, DiscordNoticesLogger } from './helpers/discord-notices-feature'
import { toDiscordNotice } from './helpers/to-discord-notice'

export interface DeliverDiscordNoticesInput {
  /** Already persisted: a notice that is not delivered is still in the bell. */
  readonly notifications: readonly UserNotification[]
  /** The invite of the Squad that became Ready, or `null` when none did. */
  readonly discordLink: string | null
}

export interface IDeliverDiscordNoticesUseCase {
  /** Starts the deliveries and returns at once. Never throws, and no failure reaches the caller. */
  execute(input: DeliverDiscordNoticesInput): void
}

type Recipients = ReadonlyMap<string, DiscordNoticeSettings>

/**
 * Sends the Discord Notice of each User Notification to the people whose notices are on. Every delivery is
 * on its own, so one that fails or is slow never affects another, and nothing is queued or tried later.
 */
export class DeliverDiscordNoticesUseCase implements IDeliverDiscordNoticesUseCase {
  /** The deliveries in progress, by notification id. */
  private readonly pending = new Map<string, Promise<void>>()
  private stopped = false

  constructor(
    private readonly settings: IDiscordNoticeSettingsRepository,
    private readonly feature: DiscordNoticesFeature | null,
    private readonly logger: DiscordNoticesLogger
  ) {}

  execute({ notifications, discordLink }: DeliverDiscordNoticesInput): void {
    if (!this.feature || this.stopped) return
    const { sender } = this.feature

    const deliveries = notifications.flatMap((notification) => {
      const notice = toDiscordNotice(notification, discordLink)
      return notice ? [{ notification, notice }] : []
    })
    if (deliveries.length === 0) return

    const recipients = this.findRecipients(deliveries.map(({ notification }) => notification))
    for (const { notification, notice } of deliveries) {
      this.track(notification.id, this.deliver(sender, notification, notice, recipients))
    }
  }

  /** Waits for the deliveries in progress, for at most `timeoutMs`, and drops the rest. */
  async drain(timeoutMs: number): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs)
    })
    await Promise.race([Promise.all(this.pending.values()), timeout])
    clearTimeout(timer)

    this.stopped = true
    if (this.pending.size === 0) return
    this.logger.warn(
      { notificationIds: [...this.pending.keys()] },
      'Discord notices still in progress were dropped at shutdown'
    )
  }

  private track(notificationId: string, delivery: Promise<void>): void {
    this.pending.set(
      notificationId,
      delivery.finally(() => this.pending.delete(notificationId))
    )
  }

  /** Never rejects: when the settings cannot be read, nobody is a recipient. */
  private async findRecipients(notifications: readonly UserNotification[]): Promise<Recipients> {
    try {
      const enabled = await this.settings.findEnabled(notifications.map(({ userId }) => userId))
      return new Map(enabled.map((settings) => [settings.userId, settings]))
    } catch (error) {
      this.logger.error(
        { err: error, notificationIds: notifications.map(({ id }) => id) },
        'Discord notice recipients could not be read'
      )
      return new Map()
    }
  }

  /** Never rejects. */
  private async deliver(
    sender: DiscordNoticeSender,
    { id: notificationId, type, userId }: UserNotification,
    notice: DiscordNotice,
    recipients: Promise<Recipients>
  ): Promise<void> {
    const recipient = (await recipients).get(userId)
    if (!recipient || this.stopped) return

    const { dmChannelId, locale } = recipient
    let outcome: DiscordNoticeOutcome
    try {
      outcome = await sender.send({ dmChannelId }, notice, locale)
    } catch {
      // The sender reports every failure as an outcome. The error is left out: it may quote the message.
      this.logger.error({ notificationId, type }, 'Discord notice sender failed')
      return
    }

    // Dropped while in progress: the database may be gone.
    if (this.stopped) return

    if (outcome.kind === 'delivered') {
      this.logger.info({ notificationId, type }, 'Discord notice delivered')
      return
    }

    // The outcome carries only Discord's own numbers.
    const { kind, ...details } = outcome
    this.logger.warn(
      { notificationId, type, outcome: kind, ...details },
      'Discord notice not delivered'
    )
    if (kind === 'refused') await this.turnOff(userId, notificationId)
  }

  private async turnOff(userId: string, notificationId: string): Promise<void> {
    try {
      await this.settings.disable(userId, 'refused')
    } catch (error) {
      this.logger.error(
        { err: error, notificationId },
        'Discord notices could not be turned off after a refusal'
      )
    }
  }
}
