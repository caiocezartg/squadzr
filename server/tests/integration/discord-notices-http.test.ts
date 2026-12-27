import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import {
  discordNoticesStatusSchema,
  errorResponseSchema,
  type DiscordNoticesStatusDto,
} from '@squadzr/schemas'
import { discordNoticeSettings, user as userTable } from '@infrastructure/database/schema'
import { signIn, type TestUser } from '@test/harness/auth'
import { createLogCapture } from '@test/harness/logging'
import {
  DISCORD_NOTICES_ENV,
  buildTestServer,
  type BuildTestServerOptions,
  type TestServer,
} from '@test/harness/test-server'
import { createMockDiscordNoticeSender } from '@test/mocks'

const URL_PATH = '/api/discord-notices'
const NOW = new Date('2026-12-26T12:00:00.000Z')
const CODE = 'install-code-from-discord'

let server: TestServer
let sender: ReturnType<typeof createMockDiscordNoticeSender>
let ana: TestUser

type Method = 'GET' | 'POST' | 'DELETE' | 'PUT'

function call(method: Method, as: TestUser | null, payload?: object, url = URL_PATH) {
  return server.app.inject({ method, url, headers: as?.headers ?? {}, payload })
}

const turnOn = (as: TestUser | null = ana, payload: object = { locale: 'en' }) =>
  call('POST', as, payload)

async function statusOf(as: TestUser): Promise<DiscordNoticesStatusDto> {
  const response = await call('GET', as)
  expect(response.statusCode, response.body).toBe(200)
  return discordNoticesStatusSchema.parse(response.json())
}

async function rowOf(as: TestUser) {
  const [row] = await server.app.db
    .select()
    .from(discordNoticeSettings)
    .where(eq(discordNoticeSettings.userId, as.id))
  return row
}

async function start(options: BuildTestServerOptions = {}): Promise<void> {
  sender = createMockDiscordNoticeSender()
  server = await buildTestServer(DISCORD_NOTICES_ENV, {
    discordNoticeSender: sender,
    clock: { now: () => NOW },
    ...options,
  })
  ana = await signIn(server, 'Ana', { discordId: '4242' })
}

beforeEach(() => start())

afterEach(async () => {
  await server.close()
})

describe('GET /api/discord-notices', () => {
  it('offers the install to a person who never turned notices on', async () => {
    const status = await statusOf(ana)

    expect(status).toMatchObject({ available: true, enabled: false, disabledReason: null })
    const install = new URL(status.installUrl!)
    expect(install.origin).toBe('https://discord.com')
    expect(Object.fromEntries(install.searchParams)).toEqual({
      client_id: 'integration-test-client-id',
      integration_type: '1',
      scope: 'applications.commands',
      response_type: 'code',
      redirect_uri: 'http://localhost:5173/settings',
    })
  })
})

describe('POST /api/discord-notices', () => {
  it('exchanges the code, confirms on the account of the session and stores the settings', async () => {
    const response = await turnOn(ana, { locale: 'pt-BR', code: CODE, discordId: '666' })

    expect(response.statusCode, response.body).toBe(200)
    expect(discordNoticesStatusSchema.parse(response.json())).toMatchObject({
      available: true,
      enabled: true,
      disabledReason: null,
    })
    expect(sender.completeInstall.mock.calls).toEqual([[CODE]])
    expect(sender.send.mock.calls).toEqual([
      [{ discordUserId: '4242' }, { type: 'notices_enabled' }, 'pt-BR'],
    ])
    expect(await rowOf(ana)).toEqual({
      userId: ana.id,
      enabled: true,
      locale: 'pt-BR',
      dmChannelId: '900',
      disabledAt: null,
      disabledReason: null,
    })
    expect(await statusOf(ana)).toMatchObject({ enabled: true })
  })

  it('sends nothing when notices are already on', async () => {
    await turnOn()

    const again = await turnOn(ana, { locale: 'pt-BR', code: CODE })

    expect(again.statusCode).toBe(200)
    expect(again.json()).toMatchObject({ enabled: true })
    expect(sender.send).toHaveBeenCalledOnce()
    expect(sender.completeInstall).not.toHaveBeenCalled()
    expect((await rowOf(ana))?.locale).toBe('en')
  })

  it('answers INVALID_DISCORD_CODE to a refused code and stays off', async () => {
    sender.completeInstall.mockResolvedValue({ kind: 'invalid_code' })

    const response = await turnOn(ana, { locale: 'en', code: 'used' })

    expect(response.statusCode).toBe(422)
    expect(errorResponseSchema.parse(response.json()).error).toBe('INVALID_DISCORD_CODE')
    expect(sender.send).not.toHaveBeenCalled()
    expect(await rowOf(ana)).toBeUndefined()
  })

  it('answers DISCORD_DM_REFUSED to a refused message and stays off', async () => {
    sender.send.mockResolvedValue({ kind: 'refused', code: 50278 })

    const response = await turnOn()

    expect(response.statusCode).toBe(422)
    expect(errorResponseSchema.parse(response.json()).error).toBe('DISCORD_DM_REFUSED')
    expect(await rowOf(ana)).toBeUndefined()
  })

  it('says how long to wait when Discord rate-limits', async () => {
    sender.send.mockResolvedValue({ kind: 'rate_limited', retryAfterMs: 7_500 })

    const response = await turnOn()

    expect(response.statusCode).toBe(503)
    expect(response.json()).toMatchObject({ error: 'DISCORD_UNAVAILABLE', retryAfterMs: 7_500 })
    expect(response.headers['retry-after']).toBe('8')
  })

  it('answers DISCORD_NOTICES_UNAVAILABLE to a person without a Discord account', async () => {
    const response = await turnOn(await signIn(server, 'No Discord'))

    expect(response.statusCode).toBe(503)
    expect(response.json()).toMatchObject({ error: 'DISCORD_NOTICES_UNAVAILABLE' })
  })

  it.each([
    ['no body', undefined],
    ['an unknown locale', { locale: 'fr' }],
    ['an empty code', { locale: 'en', code: '' }],
  ])('answers 400 to %s and never asks Discord', async (_label, payload) => {
    const response = await call('POST', ana, payload)

    expect(response.statusCode).toBe(400)
    expect(sender.send).not.toHaveBeenCalled()
  })

  it('allows 5 calls per person per 10 minutes', async () => {
    const bob = await signIn(server, 'Bob', { discordId: '5151' })
    const first = []
    for (let call = 0; call < 5; call++) first.push((await turnOn()).statusCode)

    const sixth = await turnOn()

    expect(first).toEqual([200, 200, 200, 200, 200])
    expect(sixth.statusCode).toBe(429)
    const { error, retryAfterMs } = errorResponseSchema.parse(sixth.json())
    expect(error).toBe('RATE_LIMITED')
    expect(retryAfterMs).toBeGreaterThan(9 * 60_000)
    expect(retryAfterMs).toBeLessThanOrEqual(10 * 60_000)
    expect(Number(sixth.headers['retry-after'])).toBeGreaterThan(9 * 60)
    expect((await turnOn(bob)).statusCode).toBe(200)
  })
})

describe('DELETE /api/discord-notices', () => {
  it('turns notices off, says the person did it, and lets them turn back on without a code', async () => {
    await turnOn(ana, { locale: 'en', code: CODE })

    const response = await call('DELETE', ana)

    expect(response.statusCode).toBe(204)
    expect(await rowOf(ana)).toMatchObject({
      enabled: false,
      disabledAt: NOW,
      disabledReason: 'user',
    })
    expect(await statusOf(ana)).toMatchObject({ enabled: false, disabledReason: 'user' })

    expect((await turnOn(ana, { locale: 'pt-BR' })).statusCode).toBe(200)
    expect(sender.completeInstall).toHaveBeenCalledOnce()
    expect(await rowOf(ana)).toMatchObject({
      enabled: true,
      locale: 'pt-BR',
      disabledAt: null,
      disabledReason: null,
    })
  })

  it('changes nothing when notices are off', async () => {
    expect((await call('DELETE', ana)).statusCode).toBe(204)
    expect(await rowOf(ana)).toBeUndefined()

    await turnOn()
    await server.app.db
      .update(discordNoticeSettings)
      .set({ enabled: false, disabledAt: NOW, disabledReason: 'refused' })
    expect((await call('DELETE', ana)).statusCode).toBe(204)
    expect((await rowOf(ana))?.disabledReason).toBe('refused')
  })
})

describe('PUT /api/discord-notices/locale', () => {
  const setLocale = (as: TestUser | null, locale: string) =>
    call('PUT', as, { locale }, `${URL_PATH}/locale`)

  it('changes the language of notices that are on', async () => {
    await turnOn()

    expect((await setLocale(ana, 'pt-BR')).statusCode).toBe(204)

    expect((await rowOf(ana))?.locale).toBe('pt-BR')
  })

  it('does nothing when notices are off', async () => {
    expect((await setLocale(ana, 'pt-BR')).statusCode).toBe(204)
    expect(await rowOf(ana)).toBeUndefined()

    await turnOn()
    await call('DELETE', ana)
    expect((await setLocale(ana, 'pt-BR')).statusCode).toBe(204)
    expect((await rowOf(ana))?.locale).toBe('en')
  })

  it('answers 400 to an unknown locale', async () => {
    expect((await setLocale(ana, 'fr')).statusCode).toBe(400)
  })

  it('may be called by the browser app from its own origin', async () => {
    const response = await server.app.inject({
      method: 'OPTIONS',
      url: `${URL_PATH}/locale`,
      headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'PUT' },
    })

    expect(response.statusCode).toBe(204)
    expect(response.headers['access-control-allow-methods']).toContain('PUT')
  })
})

describe('every Discord Notices endpoint', () => {
  it.each<[Method, string, object | undefined]>([
    ['GET', URL_PATH, undefined],
    ['POST', URL_PATH, { locale: 'en' }],
    ['DELETE', URL_PATH, undefined],
    ['PUT', `${URL_PATH}/locale`, { locale: 'en' }],
  ])('%s %s answers 401 without a session', async (method, url, payload) => {
    expect((await call(method, null, payload, url)).statusCode).toBe(401)
    expect(sender.send).not.toHaveBeenCalled()
  })

  it('acts on the session user only', async () => {
    const bob = await signIn(server, 'Bob', { discordId: '5151' })
    await turnOn(ana)
    await turnOn(bob)

    await call('DELETE', bob)

    expect((await rowOf(ana))?.enabled).toBe(true)
    expect((await rowOf(bob))?.enabled).toBe(false)
  })
})

describe('the discord_notice_settings table', () => {
  it('loses the row of a deleted person', async () => {
    await turnOn()

    await server.app.db.delete(userTable).where(eq(userTable.id, ana.id))

    expect(await rowOf(ana)).toBeUndefined()
  })

  it.each([
    ['off without a reason', { enabled: false }],
    ['on with a reason', { enabled: true, disabledAt: NOW, disabledReason: 'user' as const }],
  ])('refuses notices that are %s', async (_label, state) => {
    await expect(
      server.app.db
        .insert(discordNoticeSettings)
        .values({ userId: ana.id, locale: 'en', dmChannelId: '900', ...state })
    ).rejects.toThrow(/discord_notice_settings_disabled_stated/)
  })
})

describe('a server that sends no Discord Notices', () => {
  it.each([
    ['has only the bot token', { DISCORD_BOT_TOKEN: DISCORD_NOTICES_ENV.DISCORD_BOT_TOKEN }],
    ['has only the switch', { DISCORD_NOTICES_ENABLED: true }],
  ])('says so when it %s', async (_label, env) => {
    await server.close()
    server = await buildTestServer(env, { discordNoticeSender: sender })
    ana = await signIn(server, 'Ana', { discordId: '4242' })

    expect(await statusOf(ana)).toEqual({
      available: false,
      enabled: false,
      disabledReason: null,
      installUrl: null,
    })
    const response = await turnOn()
    expect(response.statusCode).toBe(503)
    expect(response.json()).toMatchObject({ error: 'DISCORD_NOTICES_UNAVAILABLE' })
    expect(sender.send).not.toHaveBeenCalled()
  })
})

describe('logs of turning notices on', () => {
  it('carry the outcome, never the code, the token or the account', async () => {
    await server.close()
    const capture = createLogCapture()
    await start({ logger: capture.logger })
    sender.send.mockResolvedValue({ kind: 'refused', code: 50278 })

    await turnOn(ana, { locale: 'en', code: CODE })

    const logged = capture.lines.join('\n')
    expect(logged).toContain('"code":50278')
    for (const secret of [CODE, DISCORD_NOTICES_ENV.DISCORD_BOT_TOKEN, '4242']) {
      expect(logged).not.toContain(secret)
    }
  })
})
