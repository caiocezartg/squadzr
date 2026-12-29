import { inspect } from 'node:util'
import type { LightMyRequestResponse } from 'fastify'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { user } from '@infrastructure/database/schema'
import { signIn } from '@test/harness/auth'
import { createLogCapture } from '@test/harness/logging'
import { buildTestServer, type TestServer } from '@test/harness/test-server'

// Only Discord's HTTP endpoints are stubbed; Better Auth runs its real OAuth flow.

const CLIENT_ORIGIN = 'http://localhost:5173'
const CALLBACK_URL = `${CLIENT_ORIGIN}/`
const DISCORD_ACCESS_TOKEN = 'discord-access-token'

interface DiscordProfile {
  id: string
  username: string
  global_name: string
  avatar: string
  discriminator: string
  email: string
  verified: boolean
}

const PROFILE_BEFORE: DiscordProfile = {
  id: '80351110224678912',
  username: 'nightowl',
  global_name: 'Night Owl',
  avatar: '8342729096ea3675442027381ff50dfe',
  discriminator: '0',
  email: 'nightowl@squadzr.test',
  verified: true,
}

// The same Discord account (id and email) after a new display name and avatar.
const PROFILE_AFTER: DiscordProfile = {
  ...PROFILE_BEFORE,
  global_name: 'Night Owl Pro',
  avatar: 'c3a1f0e2b7d94a56be08f1d2c4a9e7b3',
}

function avatarUrl(profile: DiscordProfile): string {
  return `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png`
}

/** The profile is read per request, so a test can switch accounts between sign-ins. */
function stubDiscord(
  currentProfile: () => DiscordProfile,
  overrides: { token?: () => Response; user?: () => Response } = {}
): void {
  const realFetch = globalThis.fetch

  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
    if (url.origin !== 'https://discord.com') return realFetch(input, init)

    // Better Auth percent-encodes the "@" of "/users/@me"; compare the decoded path.
    const path = decodeURIComponent(url.pathname)
    if (path === '/api/oauth2/token') {
      if (overrides.token) return overrides.token()
      return Response.json({
        access_token: DISCORD_ACCESS_TOKEN,
        token_type: 'Bearer',
        expires_in: 604_800,
        refresh_token: 'discord-refresh-token',
        scope: 'identify email',
      })
    }
    if (path === '/api/users/@me') {
      if (overrides.user) return overrides.user()
      const authorization = new Headers(init?.headers).get('authorization')
      if (authorization !== `Bearer ${DISCORD_ACCESS_TOKEN}`) {
        return new Response(null, { status: 401 })
      }
      return Response.json(currentProfile())
    }
    return new Response(null, { status: 404 })
  })
}

/** The Cookie header a browser sends back for the Set-Cookie headers of a response. */
function cookieHeader(response: LightMyRequestResponse): string {
  const setCookies = [response.headers['set-cookie'] ?? []].flat().map(String)
  return setCookies.map((setCookie) => setCookie.split(';')[0]).join('; ')
}

/** Starts Discord sign-in the way the client does, keeping the state cookie and OAuth state. */
async function startDiscordSignIn(server: TestServer) {
  const response = await server.app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/social',
    headers: { origin: CLIENT_ORIGIN },
    payload: { provider: 'discord', callbackURL: CALLBACK_URL },
  })
  expect(response.statusCode).toBe(200)

  const { url }: { url: string } = response.json()
  const state = new URL(url).searchParams.get('state')
  if (!state) throw new Error('Discord authorization URL carries no state')

  return { cookie: cookieHeader(response), state }
}

/** Completes a Discord sign-in: Better Auth's authorize start, then its real OAuth callback. */
async function signInWithDiscord(server: TestServer): Promise<void> {
  const { cookie, state } = await startDiscordSignIn(server)

  const callback = await server.app.inject({
    method: 'GET',
    url: `/api/auth/callback/discord?code=discord-auth-code&state=${state}`,
    headers: { cookie },
  })

  expect(callback.statusCode).toBe(302)
  expect(callback.headers.location).toBe(CALLBACK_URL)
}

/** Reads the user table directly, so the assertions see what was persisted. */
function storedUsers(server: TestServer) {
  return server.app.db.select({ name: user.name, image: user.image }).from(user)
}

describe('Discord sign-in', () => {
  let server: TestServer
  let discordProfile: DiscordProfile

  beforeEach(async () => {
    discordProfile = PROFILE_BEFORE
    stubDiscord(() => discordProfile)
    server = await buildTestServer()
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    await server.close()
  })

  it('refreshes the stored name and avatar on every sign-in', async () => {
    await signInWithDiscord(server)
    expect(await storedUsers(server)).toEqual([
      { name: 'Night Owl', image: avatarUrl(PROFILE_BEFORE) },
    ])

    discordProfile = PROFILE_AFTER
    await signInWithDiscord(server)

    // One row: the second sign-in updates the existing user instead of creating another.
    expect(await storedUsers(server)).toEqual([
      { name: 'Night Owl Pro', image: avatarUrl(PROFILE_AFTER) },
    ])
  })
})

describe('a Discord sign-in that does not succeed', () => {
  const capture = createLogCapture('info')
  let server: TestServer

  beforeEach(async () => {
    capture.lines.length = 0
    // What Better Auth writes itself, through its own logger or its router's.
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    server = await buildTestServer({}, { logger: capture.logger })
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    await server.close()
  })

  /** Every error line is one event in Sentry. */
  const errors = () =>
    capture.lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter((line) => line.level === 50)

  async function callback(query = 'code=discord-auth-code'): Promise<string> {
    const { cookie, state } = await startDiscordSignIn(server)
    const response = await server.app.inject({
      method: 'GET',
      url: `/api/auth/callback/discord?${query}&state=${state}`,
      headers: { cookie },
    })
    return String(response.headers.location)
  }

  it.each([
    [
      'Discord refuses the credentials',
      { token: () => Response.json({ error: 'invalid_client' }, { status: 401 }) },
      'invalid_code',
    ],
    [
      'Discord refuses the credentials with a 400',
      { token: () => Response.json({ error: 'invalid_client' }, { status: 400 }) },
      'invalid_code',
    ],
    [
      'Discord blocks the server',
      { token: () => Response.json({ message: 'Forbidden' }, { status: 403 }) },
      'invalid_code',
    ],
    [
      'Discord cannot be reached',
      {
        token: () => {
          throw new TypeError('fetch failed')
        },
      },
      'invalid_code',
    ],
    [
      'Discord does not return the profile',
      { user: () => new Response(null, { status: 500 }) },
      'unable_to_get_user_info',
    ],
  ])('logs one error when %s', async (_case, overrides, code) => {
    stubDiscord(() => PROFILE_BEFORE, overrides)

    expect(await callback()).toContain(`error=${code}`)
    expect(errors()).toEqual([
      expect.objectContaining({
        msg: 'Better Auth failed a request',
        method: 'GET',
        path: '/api/auth/callback/discord',
      }),
    ])
  })

  it.each([
    [
      'read',
      sql`ALTER TABLE account RENAME TO account_gone`,
      'internal_server_error',
      'relation "account" does not exist',
    ],
    [
      'stored',
      sql`ALTER TABLE "user" ADD CONSTRAINT refuse_everyone CHECK (name = '')`,
      'unable_to_create_user',
      'violates check constraint "refuse_everyone"',
    ],
  ])('logs one error when the user cannot be %s', async (_case, breakage, code, cause) => {
    stubDiscord(() => PROFILE_BEFORE)
    await server.app.db.execute(breakage)

    expect(await callback()).toContain(`error=${code}`)
    expect(errors()).toEqual([
      expect.objectContaining({
        path: '/api/auth/callback/discord',
        err: expect.objectContaining({ message: expect.stringContaining(cause) }),
      }),
    ])
    // The refused row, as PostgreSQL repeats it, reaches neither our log nor Better Auth's console.
    const printed = capture.lines.join() + inspect(vi.mocked(console.error).mock.calls)
    expect(printed).toContain(cause.split('"')[1])
    expect(printed).not.toContain(PROFILE_BEFORE.email)
  })

  it('logs one error when PostgreSQL refuses a value the visitor did not send', async () => {
    stubDiscord(() => PROFILE_BEFORE)
    await server.app.db.execute(sql`
      CREATE FUNCTION refuse_date() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'bad date' USING ERRCODE = '22007'; END;
      $$ LANGUAGE plpgsql
    `)
    await server.app.db.execute(
      sql`CREATE TRIGGER refuse_date BEFORE INSERT ON "user" FOR EACH ROW EXECUTE FUNCTION refuse_date()`
    )

    expect(await callback()).toContain('error=unable_to_create_user')
    expect(errors()).toEqual([
      expect.objectContaining({ err: expect.objectContaining({ code: '22007' }) }),
    ])
  })

  it('logs one error, with its cause, when a session cannot be read', async () => {
    const player = await signIn(server)
    await server.app.db.execute(sql`ALTER TABLE session RENAME TO session_gone`)

    for (const url of ['/api/auth/get-session', '/api/users/me']) {
      capture.lines.length = 0
      const response = await server.app.inject({ method: 'GET', url, headers: player.headers })

      expect(response.statusCode).toBe(500)
      expect(errors()).toHaveLength(1)
      expect(capture.lines.join()).toContain('relation \\"session\\" does not exist')
    }
  })

  it('logs no error for a refusal', async () => {
    stubDiscord(() => PROFILE_BEFORE, {
      token: () => Response.json({ error: 'invalid_grant' }, { status: 400 }),
    })

    expect(await callback()).toContain('error=invalid_code')
    expect(await callback('error=access_denied')).toContain('error=access_denied')
    // The visitor writes this one, so it proves nothing.
    expect(await callback('error=internal_server_error')).toContain('error=internal_server_error')
    await server.app.inject('/api/auth/callback/discord?code=a&state=forged')
    await server.app.inject('/api/auth/callback/discord?code=a')
    // PostgreSQL refuses the NUL byte with 22021.
    await server.app.inject('/api/auth/callback/discord?code=a&state=%00')
    await server.app.inject('/api/auth/nowhere')

    expect(errors()).toEqual([])
    expect(capture.lines.join()).not.toContain('forged')
  })
})
