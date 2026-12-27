import type { Locale, SquadPreviewKey } from '@squadzr/schemas'

interface DiscordSquadNotice {
  readonly squadName: string
  readonly gameName: string
}

/** A Squad that still exists: it can be opened, and its slots shown. */
interface DiscordLiveSquadNotice extends DiscordSquadNotice {
  readonly squadCode: string
  /** Its game, slots and language, which its image shows; `null` when they are not known. */
  readonly preview: SquadPreviewKey | null
}

/** A Squad that is gone: all that is left to show is its game. */
interface DiscordClosedSquadNotice extends DiscordSquadNotice {
  readonly gameCoverUrl: string | null
}

/** What a direct message says. The sender owns its wording and its Discord formatting. */
export type DiscordNotice =
  /** The confirmation that turning notices on worked. */
  | { readonly type: 'notices_enabled' }
  /** The only notice that carries the Squad's Discord invite. */
  | (DiscordLiveSquadNotice & { readonly type: 'room_ready'; readonly discordLink: string | null })
  | (DiscordLiveSquadNotice & { readonly type: 'host_transferred' })
  | (DiscordClosedSquadNotice & { readonly type: 'room_closed' })
  | (DiscordClosedSquadNotice & { readonly type: 'room_closed_by_admin'; readonly reason: string })

/** Who a notice goes to: a known direct message channel, or an account whose channel is still to be opened. */
export type DiscordNoticeRecipient =
  | { readonly dmChannelId: string }
  | { readonly discordUserId: string }

/** Discord could not be asked now. `status` and `code` are Discord's own numbers, safe to log. */
export type DiscordOutage =
  /** `retryAfterMs` is how long Discord asked to wait, when it said so. */
  | { readonly kind: 'rate_limited'; readonly retryAfterMs?: number }
  | { readonly kind: 'unreachable'; readonly status?: number; readonly code?: number }

export type DiscordNoticeOutcome =
  | { readonly kind: 'delivered'; readonly dmChannelId: string }
  /** The person did not add the bot, or does not accept its direct messages. */
  | { readonly kind: 'refused'; readonly code: number }
  | DiscordOutage

export type DiscordInstallOutcome =
  | { readonly kind: 'completed' }
  /** Discord does not accept the code: made up, expired or already used. */
  | { readonly kind: 'invalid_code' }
  | DiscordOutage

/** Sends direct messages as the Squadzr bot. */
export interface DiscordNoticeSender {
  /**
   * Finishes an install by exchanging the `code` Discord returned: until then Discord refuses the direct
   * messages. The tokens it answers with are discarded. Never rejects: every failure is an outcome.
   */
  completeInstall(code: string): Promise<DiscordInstallOutcome>
  /** Never rejects: every failure is an outcome. */
  send(
    recipient: DiscordNoticeRecipient,
    notice: DiscordNotice,
    locale: Locale
  ): Promise<DiscordNoticeOutcome>
}
