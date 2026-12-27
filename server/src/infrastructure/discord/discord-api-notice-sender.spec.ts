import { describe, expect, it, vi } from 'vitest'
import type { DiscordNotice } from '@domain/services/discord-notice-sender.interface'
import { DiscordApiNoticeSender } from './discord-api-notice-sender'
import { discordNoticeCard } from './discord-notice-card'
import type { FetchLike, Sleep } from './discord-request'

const BOT_TOKEN = 'fake-bot-token'
const CLIENT_SECRET = 'fake-client-secret'
const INVITE = 'https://discord.gg/squadzr'
const CHANNELS_URL = 'https://discord.com/api/v10/users/@me/channels'
const MESSAGES_URL = 'https://discord.com/api/v10/channels/900/messages'

const READY: DiscordNotice = {
  type: 'room_ready',
  squadName: '*Ranked*',
  gameName: 'VALORANT',
  squadCode: 'ABC123',
  preview: null,
  discordLink: INVITE,
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers })
const channel = () => json({ id: '900', type: 1 })
const message = () => json({ id: '1', content: 'sent' })
const refusal = (code: number) => json({ message: 'Cannot send messages to this user', code }, 403)
const tooMany = (retryAfter: number) => json({ retry_after: retryAfter, global: false }, 429)

/** A sender whose Discord answers each request with the next answer; the sleeper never really waits. */
function senderAnswering(...answers: Array<Response | Error>) {
  const queue = [...answers]
  const fetchImpl = vi.fn<FetchLike>(() => {
    const next = queue.shift() ?? new Error('no answer left')
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
  })
  const sleep = vi.fn<Sleep>(() => Promise.resolve())
  const sender = new DiscordApiNoticeSender({
    botToken: BOT_TOKEN,
    clientId: '123',
    clientSecret: CLIENT_SECRET,
    redirectUri: 'https://squadzr.app/settings',
    appUrl: 'https://squadzr.app',
    fetchImpl,
    sleep,
  })
  return {
    sender,
    sleep,
    urls: () => fetchImpl.mock.calls.map(([url]) => url),
    request: (index: number) => fetchImpl.mock.calls[index]?.[1] ?? {},
    body: (index: number): unknown =>
      JSON.parse(String(fetchImpl.mock.calls[index]?.[1]?.body ?? 'null')),
  }
}

const toAccount = { discordUserId: '4242' }
const toChannel = { dmChannelId: '900' }

describe('DiscordApiNoticeSender.send', () => {
  it('opens the channel of an account, then sends the message as the bot', async () => {
    const discord = senderAnswering(channel(), message())

    await expect(discord.sender.send(toAccount, READY, 'en')).resolves.toEqual({
      kind: 'delivered',
      dmChannelId: '900',
    })

    expect(discord.urls()).toEqual([CHANNELS_URL, MESSAGES_URL])
    expect(discord.body(0)).toEqual({ recipient_id: '4242' })
    for (const index of [0, 1]) {
      const headers = new Headers(discord.request(index).headers)
      expect(discord.request(index).method).toBe('POST')
      expect(headers.get('authorization')).toBe(`Bot ${BOT_TOKEN}`)
      expect(headers.get('content-type')).toBe('application/json')
      expect(headers.get('user-agent')).toBe('DiscordBot (https://squadzr.app, 1.0)')
    }
  })

  it('sends straight to a known channel', async () => {
    const discord = senderAnswering(message())

    await expect(discord.sender.send(toChannel, READY, 'en')).resolves.toEqual({
      kind: 'delivered',
      dmChannelId: '900',
    })

    expect(discord.urls()).toEqual([MESSAGES_URL])
  })

  it('sends the card of the notice, mentioning nobody and with its embed shown', async () => {
    const discord = senderAnswering(message())

    await discord.sender.send(toChannel, READY, 'pt-BR')

    const body = discord.body(0)
    expect(body).toEqual({
      ...discordNoticeCard(READY, 'pt-BR', 'https://squadzr.app'),
      allowed_mentions: { parse: [] },
    })
    // The flag that suppresses embeds would hide the card.
    expect(body).not.toHaveProperty('flags')
    expect(body).toMatchObject({ embeds: [{ title: '\\*Ranked\\*' }] })
  })

  it.each([50278, 50007])('reports %d as refused when opening the channel', async (code) => {
    const discord = senderAnswering(refusal(code))

    await expect(discord.sender.send(toAccount, READY, 'en')).resolves.toEqual({
      kind: 'refused',
      code,
    })
    expect(discord.urls()).toEqual([CHANNELS_URL])
  })

  it.each([50278, 50007])('reports %d as refused when sending the message', async (code) => {
    const discord = senderAnswering(channel(), refusal(code))

    await expect(discord.sender.send(toAccount, READY, 'en')).resolves.toEqual({
      kind: 'refused',
      code,
    })
  })

  it.each([
    [
      'another Discord error',
      json({ message: 'Unauthorized', code: 0 }, 401),
      { status: 401, code: 0 },
    ],
    ['an answer that is not JSON', new Response('<html>', { status: 502 }), { status: 502 }],
    ['a network failure', new Error('socket closed'), {}],
  ])('reports %s as unreachable and does not try again', async (_label, answer, details) => {
    const discord = senderAnswering(answer)

    await expect(discord.sender.send(toChannel, READY, 'en')).resolves.toEqual({
      kind: 'unreachable',
      ...details,
    })
    expect(discord.urls()).toHaveLength(1)
  })

  it('reports a channel it cannot read as unreachable', async () => {
    const discord = senderAnswering(json({ id: '../../guilds/1' }))

    await expect(discord.sender.send(toAccount, READY, 'en')).resolves.toEqual({
      kind: 'unreachable',
    })
    expect(discord.urls()).toHaveLength(1)
  })

  it('waits out a rate limit of up to 2 seconds and tries once more', async () => {
    const discord = senderAnswering(tooMany(2), message())

    await expect(discord.sender.send(toChannel, READY, 'en')).resolves.toMatchObject({
      kind: 'delivered',
    })
    expect(discord.sleep.mock.calls).toEqual([[2_000]])
  })

  it('gives up on a longer rate limit at once', async () => {
    const discord = senderAnswering(tooMany(2.001))

    await expect(discord.sender.send(toChannel, READY, 'en')).resolves.toEqual({
      kind: 'rate_limited',
      retryAfterMs: 2_001,
    })
    expect(discord.sleep).not.toHaveBeenCalled()
  })

  it('gives up on a second rate limit', async () => {
    const discord = senderAnswering(tooMany(1), tooMany(1))

    await expect(discord.sender.send(toChannel, READY, 'en')).resolves.toEqual({
      kind: 'rate_limited',
      retryAfterMs: 1_000,
    })
    expect(discord.urls()).toHaveLength(2)
  })

  it('waits 8 seconds for each answer, longer than the invite lookup', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const discord = senderAnswering(json({ id: '1' }))

    await discord.sender.send(toChannel, READY, 'en')

    expect(timeout.mock.calls).toEqual([[8_000]])
    timeout.mockRestore()
  })

  it('abandons a request that takes longer than the timeout', async () => {
    const fetchImpl: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
    const sender = new DiscordApiNoticeSender({
      botToken: BOT_TOKEN,
      clientId: '123',
      clientSecret: CLIENT_SECRET,
      redirectUri: 'https://squadzr.app/settings',
      appUrl: 'https://squadzr.app',
      fetchImpl,
      timeoutMs: 10,
    })

    await expect(sender.send(toChannel, READY, 'en')).resolves.toEqual({ kind: 'unreachable' })
    await expect(sender.completeInstall('code')).resolves.toEqual({ kind: 'unreachable' })
  })
})

describe('DiscordApiNoticeSender.completeInstall', () => {
  it('exchanges the code with the credentials of the application and the redirect of the install', async () => {
    const answer = json({ access_token: 'access', refresh_token: 'refresh' })
    const discord = senderAnswering(answer)

    await expect(discord.sender.completeInstall('install code&x=1')).resolves.toEqual({
      kind: 'completed',
    })

    expect(discord.urls()).toEqual(['https://discord.com/api/v10/oauth2/token'])
    const { body, headers } = discord.request(0)
    // `fetch` sets the form content type from the body itself.
    expect(body).toBeInstanceOf(URLSearchParams)
    expect(Object.fromEntries(body as URLSearchParams)).toEqual({
      grant_type: 'authorization_code',
      code: 'install code&x=1',
      redirect_uri: 'https://squadzr.app/settings',
      client_id: '123',
      client_secret: CLIENT_SECRET,
    })
    expect(new Headers(headers).has('authorization')).toBe(false)
    // The tokens are discarded unread.
    expect(answer.bodyUsed).toBe(false)
  })

  it('reports a code Discord refuses', async () => {
    const discord = senderAnswering(json({ error: 'invalid_grant' }, 400))

    await expect(discord.sender.completeInstall('used')).resolves.toEqual({ kind: 'invalid_code' })
  })

  it.each([401, 500])('reports status %d as unreachable, not as a bad code', async (status) => {
    const discord = senderAnswering(json({ error: 'invalid_client' }, status))

    await expect(discord.sender.completeInstall('code')).resolves.toEqual({
      kind: 'unreachable',
      status,
    })
  })

  it('follows the same rate limit rule', async () => {
    const short = senderAnswering(tooMany(1), json({}))
    const long = senderAnswering(tooMany(30))

    await expect(short.sender.completeInstall('code')).resolves.toEqual({ kind: 'completed' })
    await expect(long.sender.completeInstall('code')).resolves.toEqual({
      kind: 'rate_limited',
      retryAfterMs: 30_000,
    })
  })
})
