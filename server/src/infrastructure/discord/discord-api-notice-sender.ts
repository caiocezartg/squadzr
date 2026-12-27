import { z } from 'zod'
import type { Locale } from '@squadzr/schemas'
import type {
  DiscordInstallOutcome,
  DiscordNotice,
  DiscordNoticeOutcome,
  DiscordNoticeRecipient,
  DiscordNoticeSender,
  DiscordOutage,
} from '@domain/services/discord-notice-sender.interface'
import { snowflake } from './discord-invite.schemas'
import { discordNoticeText } from './discord-notice-text'
import {
  DISCORD_API_URL,
  DISCORD_TIMEOUT_MS,
  askDiscord,
  sleepFor,
  type FetchLike,
  type Sleep,
} from './discord-request'

/** Discord's codes for a direct message it will not deliver: the app is not installed, or DMs are closed. */
const REFUSED_CODES: ReadonlySet<number> = new Set([50278, 50007])
/** The message flag that keeps Discord from unfurling the links of a message. */
const SUPPRESS_EMBEDS = 1 << 2

const dmChannelSchema = z.object({ id: snowflake })
const errorSchema = z.object({ code: z.number().int() })

type Failure = Exclude<DiscordNoticeOutcome, { kind: 'delivered' }>

export interface DiscordApiNoticeSenderOptions {
  /** The bot of the application `clientId` names. */
  readonly botToken: string
  readonly clientId: string
  readonly clientSecret: string
  /** The address the install returned to: Discord wants the very string the install URL carried. */
  readonly redirectUri: string
  /** The origin the app is served from, for the links in a message. */
  readonly appUrl: string
  readonly fetchImpl?: FetchLike
  readonly timeoutMs?: number
  readonly sleep?: Sleep
}

/**
 * Sends Discord Notices through Discord's HTTP API. A request that takes longer than the timeout is
 * abandoned, a short rate limit is waited out once, and nothing Discord does makes this reject. The token,
 * the message and the invite never reach an outcome.
 */
export class DiscordApiNoticeSender implements DiscordNoticeSender {
  private readonly fetchImpl: FetchLike
  private readonly timeoutMs: number
  private readonly sleep: Sleep

  constructor(private readonly options: DiscordApiNoticeSenderOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch
    this.timeoutMs = options.timeoutMs ?? DISCORD_TIMEOUT_MS
    this.sleep = options.sleep ?? sleepFor
  }

  async completeInstall(code: string): Promise<DiscordInstallOutcome> {
    const { clientId, clientSecret, redirectUri } = this.options
    try {
      const answer = await askDiscord(
        () =>
          this.post(
            '/oauth2/token',
            {},
            new URLSearchParams({
              grant_type: 'authorization_code',
              code,
              redirect_uri: redirectUri,
              client_id: clientId,
              client_secret: clientSecret,
            })
          ),
        this.sleep
      )
      if (answer.kind === 'rate_limited') return answer

      // The answer carries the tokens: its body is never read.
      const { ok, status } = answer.response
      if (ok) return { kind: 'completed' }
      return status === 400 ? { kind: 'invalid_code' } : { kind: 'unreachable', status }
    } catch {
      // A timeout or a network failure.
      return { kind: 'unreachable' }
    }
  }

  async send(
    recipient: DiscordNoticeRecipient,
    notice: DiscordNotice,
    locale: Locale
  ): Promise<DiscordNoticeOutcome> {
    try {
      if ('dmChannelId' in recipient) {
        return await this.sendTo(recipient.dmChannelId, notice, locale)
      }
      const channel = await this.openChannel(recipient.discordUserId)
      return channel.kind === 'opened'
        ? await this.sendTo(channel.dmChannelId, notice, locale)
        : channel
    } catch {
      // A timeout, a network failure or an answer that is not JSON.
      return { kind: 'unreachable' }
    }
  }

  private async openChannel(
    discordUserId: string
  ): Promise<{ readonly kind: 'opened'; readonly dmChannelId: string } | Failure> {
    const answer = await this.askAsBot('/users/@me/channels', { recipient_id: discordUserId })
    if (answer.kind !== 'accepted') return answer

    const channel = dmChannelSchema.safeParse(await answer.response.json())
    return channel.success
      ? { kind: 'opened', dmChannelId: channel.data.id }
      : { kind: 'unreachable' }
  }

  private async sendTo(
    dmChannelId: string,
    notice: DiscordNotice,
    locale: Locale
  ): Promise<DiscordNoticeOutcome> {
    const answer = await this.askAsBot(`/channels/${encodeURIComponent(dmChannelId)}/messages`, {
      content: discordNoticeText(notice, locale, this.options.appUrl),
      allowed_mentions: { parse: [] },
      // The reason is an admin's own words, sent as written: a link in it must not unfurl.
      ...(notice.type === 'room_closed_by_admin' && { flags: SUPPRESS_EMBEDS }),
    })
    return answer.kind === 'accepted' ? { kind: 'delivered', dmChannelId } : answer
  }

  private async askAsBot(
    path: string,
    body: Record<string, unknown>
  ): Promise<{ readonly kind: 'accepted'; readonly response: Response } | Failure> {
    const answer = await askDiscord(
      () =>
        this.post(
          path,
          {
            Authorization: `Bot ${this.options.botToken}`,
            'Content-Type': 'application/json',
          },
          JSON.stringify(body)
        ),
      this.sleep
    )
    if (answer.kind === 'rate_limited') return answer
    return answer.response.ok
      ? { kind: 'accepted', response: answer.response }
      : await toFailure(answer.response)
  }

  private post(
    path: string,
    headers: Record<string, string>,
    body: string | URLSearchParams
  ): Promise<Response> {
    return this.fetchImpl(`${DISCORD_API_URL}${path}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        // The format Discord's API reference asks of every client.
        'User-Agent': `DiscordBot (${this.options.appUrl}, 1.0)`,
        ...headers,
      },
      body,
      signal: AbortSignal.timeout(this.timeoutMs),
    })
  }
}

/** Reads only Discord's error code, never its message. */
async function toFailure(response: Response): Promise<Failure> {
  const code = await errorCodeOf(response)
  if (code !== undefined && REFUSED_CODES.has(code)) return { kind: 'refused', code }

  const outage: DiscordOutage = { kind: 'unreachable', status: response.status }
  return code === undefined ? outage : { ...outage, code }
}

async function errorCodeOf(response: Response): Promise<number | undefined> {
  try {
    const body = errorSchema.safeParse(await response.json())
    return body.success ? body.data.code : undefined
  } catch {
    return undefined
  }
}
