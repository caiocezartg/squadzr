import type {
  DiscordChannelKind,
  DiscordInviteChannel,
  DiscordInvitePreviewOutcome,
  DiscordInvitePreviewProvider,
} from '@domain/services/discord-invite-preview-provider.interface'
import { discordInviteResponseSchema, type DiscordInviteResponse } from './discord-invite.schemas'
import {
  DISCORD_API_URL,
  DISCORD_TIMEOUT_MS,
  askDiscord,
  sleepFor,
  type FetchLike,
  type Sleep,
} from './discord-request'

const INVITES_URL = `${DISCORD_API_URL}/invites`
const CDN_URL = 'https://cdn.discordapp.com'
const ICON_SIZE = 128
const BACKDROP_SIZE = 480

/** Discord's channel types for a voice channel and a stage channel. */
const VOICE_CHANNEL_TYPE = 2
const STAGE_CHANNEL_TYPE = 13

/** The part of a logger this provider uses; Fastify's logger fits. */
export interface DiscordLookupLogger {
  warn(details: Record<string, unknown>, message: string): void
}

type Guild = NonNullable<DiscordInviteResponse['guild']>

export interface DiscordApiInvitePreviewOptions {
  readonly fetchImpl?: FetchLike
  readonly timeoutMs?: number
  /**
   * The token of a Discord application's bot. Set, the lookup is sent as `Authorization: Bot <token>` and
   * Discord rate-limits the application instead of this server's address. Unset, it carries no credentials.
   */
  readonly botToken?: string
  readonly sleep?: Sleep
  readonly logger?: DiscordLookupLogger
}

/**
 * Reads an invite's server and target channel from Discord's invite endpoint. A request that takes longer
 * than the timeout is abandoned, a short rate limit is waited out once, and nothing Discord does makes this
 * reject. The token never reaches a log line, an outcome or an error.
 */
export class DiscordApiInvitePreviewProvider implements DiscordInvitePreviewProvider {
  private readonly fetchImpl: FetchLike
  private readonly timeoutMs: number
  private readonly botToken: string | undefined
  private readonly sleep: Sleep
  private readonly logger: DiscordLookupLogger | undefined

  constructor(options: DiscordApiInvitePreviewOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch
    this.timeoutMs = options.timeoutMs ?? DISCORD_TIMEOUT_MS
    this.botToken = options.botToken
    this.sleep = options.sleep ?? sleepFor
    this.logger = options.logger
  }

  async fetch(inviteCode: string): Promise<DiscordInvitePreviewOutcome> {
    const outcome = await this.lookup(inviteCode)
    this.logOutage(inviteCode, outcome)
    return outcome
  }

  private async lookup(inviteCode: string): Promise<DiscordInvitePreviewOutcome> {
    try {
      const answer = await askDiscord(() => this.request(inviteCode), this.sleep)
      return answer.kind === 'answered' ? await toOutcome(answer.response) : answer
    } catch {
      // A timeout, a network failure or a body that is not JSON.
      return { kind: 'unreachable' }
    }
  }

  private request(inviteCode: string): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (this.botToken) headers['Authorization'] = `Bot ${this.botToken}`

    return this.fetchImpl(
      `${INVITES_URL}/${encodeURIComponent(inviteCode)}?with_counts=true&with_expiration=true`,
      { headers, signal: AbortSignal.timeout(this.timeoutMs) }
    )
  }

  /** Every answer that blocks creating a Squad is logged, so production tells whether 429s really happen. */
  private logOutage(inviteCode: string, outcome: DiscordInvitePreviewOutcome): void {
    if (outcome.kind !== 'rate_limited' && outcome.kind !== 'unreachable') return

    this.logger?.warn(
      {
        inviteCode,
        outcome: outcome.kind,
        retryAfterMs: outcome.kind === 'rate_limited' ? (outcome.retryAfterMs ?? null) : null,
        // The status is safe to log and tells a rejected token (401, 403) from an outage.
        status: outcome.kind === 'unreachable' ? (outcome.status ?? null) : null,
      },
      `Discord invite lookup was ${outcome.kind}`
    )
  }
}

async function toOutcome(response: Response): Promise<DiscordInvitePreviewOutcome> {
  if (response.status === 404) return { kind: 'invalid' }
  if (!response.ok) return { kind: 'unreachable', status: response.status }

  const parsed = discordInviteResponseSchema.safeParse(await response.json())
  if (!parsed.success) return { kind: 'unreachable' }

  const { guild } = parsed.data
  // An invite with no server behind it (a group DM, say) has nothing to preview.
  if (!guild) return { kind: 'invalid' }

  return {
    kind: 'found',
    preview: {
      name: guild.name,
      iconUrl: iconUrl(guild),
      backdropUrl: backdropUrl(guild),
      memberCount: parsed.data.approximate_member_count ?? null,
      onlineCount: parsed.data.approximate_presence_count ?? null,
      expiresAt: parsed.data.expires_at ?? null,
      channel: toChannel(parsed.data.channel),
    },
  }
}

function toChannel(channel: DiscordInviteResponse['channel']): DiscordInviteChannel | null {
  if (!channel) return null
  return { id: channel.id, name: channel.name, kind: channelKind(channel.type) }
}

/** Discord's type numbers end here: the domain only knows voice, stage and other. */
function channelKind(type: number): DiscordChannelKind {
  if (type === VOICE_CHANNEL_TYPE) return 'voice'
  if (type === STAGE_CHANNEL_TYPE) return 'stage'
  return 'other'
}

/** An animated icon (hash starting `a_`) is a GIF, any other a PNG. */
function iconUrl(guild: Guild): string | null {
  if (!guild.icon) return null
  const extension = guild.icon.startsWith('a_') ? 'gif' : 'png'
  return `${CDN_URL}/icons/${guild.id}/${guild.icon}.${extension}?size=${ICON_SIZE}`
}

/** Always a still PNG: an animated banner is megabytes, and the backdrop sits dim behind the card. */
function backdropUrl(guild: Guild): string | null {
  if (guild.banner) {
    return `${CDN_URL}/banners/${guild.id}/${guild.banner}.png?size=${BACKDROP_SIZE}`
  }
  if (guild.splash) {
    return `${CDN_URL}/splashes/${guild.id}/${guild.splash}.png?size=${BACKDROP_SIZE}`
  }
  return null
}
