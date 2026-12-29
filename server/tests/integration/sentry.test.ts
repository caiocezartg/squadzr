import { once } from 'node:events'
import { get as httpGet, type IncomingMessage } from 'node:http'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import { signIn } from '@test/harness/auth'
import {
  startFakeNetwork,
  startProductionProcess,
  type FakeNetwork,
  type ProductionProcess,
} from '@test/harness/production-process'
import { insertGame } from '@test/harness/rooms'
import { buildTestServer, type TestServer } from '@test/harness/test-server'

// These run the module production runs (`src/index.ts`) as its own Bun process, with a local server in place
// of Sentry: what is asserted is what would have left the machine. `sentry.spec.ts` covers the kinds of error
// in-process, with a fake transport.

const REVISION = 'a'.repeat(40)
const EDGE_TOKEN = 'planted-edge-token-with-32-plus-characters'
const EDGE = { 'x-squadzr-edge-auth': EDGE_TOKEN }
const DATABASE_ERROR = 'planted-database-error'
const CLIENT_IP = '203.0.113.77'
const CLIENT_ORIGIN = 'http://localhost:5173'

let database: TestServer
let network: FakeNetwork
let api: ProductionProcess | undefined

async function openWorld(): Promise<void> {
  database = await buildTestServer()
  network = await startFakeNetwork()
}

async function closeWorld(): Promise<void> {
  await api?.kill()
  api = undefined
  await network.close()
  await database.close()
}

async function start(env: Record<string, string> = {}): Promise<ProductionProcess> {
  api = await startProductionProcess(
    {
      DATABASE_URL: database.databaseUrl,
      SENTRY_DSN: network.dsn,
      SENTRY_TRACES_SAMPLE_RATE: '1',
      SQUADZR_REVISION: REVISION,
      ...env,
    },
    network
  )
  return api
}

/** Makes every write to `rooms` fail with a message that carries planted text. */
async function breakRoomCreation(): Promise<void> {
  await database.app.db.execute(
    sql.raw(`
      CREATE FUNCTION fail_room() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION '${DATABASE_ERROR} %', NEW.name USING DETAIL = '${DATABASE_ERROR}'; END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER fail_room BEFORE INSERT ON rooms FOR EACH ROW EXECUTE FUNCTION fail_room();
    `)
  )
}

async function failingRoomRequest() {
  const player = await signIn(database, 'Planted Name')
  const game = await insertGame(database)
  return {
    method: 'POST',
    headers: { ...player.headers, 'content-type': 'application/json' } as Record<string, string>,
    body: JSON.stringify({
      name: 'planted-body',
      gameId: game.id,
      discordLink: 'https://discord.gg/plantedinvite',
    }),
  }
}

interface SentEvent {
  transaction: string
  exception: { values: { value: string; stacktrace?: { frames: { filename: string }[] } }[] }
  contexts: { request?: Record<string, unknown>; log?: Record<string, unknown> }
}

interface SentAttributes {
  [key: string]: { value: unknown }
}

const events = () => network.items('event') as unknown as SentEvent[]

const batched = <T>(type: 'log' | 'span') =>
  network.items(type).flatMap((payload) => payload.items as T[])

const valuesOf = (attributes: SentAttributes) =>
  Object.fromEntries(Object.entries(attributes).map(([key, { value }]) => [key, value]))

describe('a running API', () => {
  const statuses: Record<string, number[]> = {}
  let player: Awaited<ReturnType<typeof signIn>>

  beforeAll(async () => {
    await openWorld()
    player = await signIn(database)
    const admin = await signIn(database, 'Ada', { role: 'admin' })
    const failing = await failingRoomRequest()
    const { url, stop, logLines } = await start({
      EDGE_AUTH_TOKEN: EDGE_TOKEN,
      IGDB_CLIENT_ID: 'fake-id',
      IGDB_CLIENT_SECRET: 'fake-secret',
    })
    const request = async (step: string, path: string, init: RequestInit = {}) => {
      const headers = { ...EDGE, 'cf-connecting-ip': CLIENT_IP, ...init.headers }
      const { status } = await fetch(`${url}${path}`, {
        ...init,
        headers,
        signal: AbortSignal.timeout(10_000),
      })
      ;(statuses[step] ??= []).push(status)
    }

    await request('health', '/health')
    await request('profile', `/api/users/${player.id}/profile?a=1`, { headers: player.headers })
    const socket = new WebSocket(`${url.replace('http', 'ws')}/ws`, { headers: EDGE } as never)
    const signal = AbortSignal.timeout(10_000)
    await once(socket, 'message', { signal })
    const closed = once(socket, 'close', { signal })
    socket.close()
    await closed

    for (const path of ['/api/users/me', '/nowhere', '/api/games?limit=nope'])
      await request('refused', path)
    await request('invite', '/api/discord/invites/plantedcode', { headers: player.headers })

    const forwarded = { 'x-forwarded-for': '198.51.100.44' }
    for (const headers of [
      { ...forwarded, 'x-squadzr-edge-auth': '' },
      { ...forwarded, 'cf-connecting-ip': 'not-an-ip' },
      forwarded,
    ])
      await request('addresses', '/api/games', { headers })

    // The same failure twice is two failures: neither is folded into the other.
    await breakRoomCreation()
    for (let i = 0; i < 2; i++) {
      await request('room', '/api/rooms?secret=planted-query', {
        ...failing,
        headers: {
          ...failing.headers,
          cookie: `${failing.headers.cookie}; other=planted-cookie`,
          authorization: 'Bearer planted-authorization',
          'x-forwarded-for': CLIENT_IP,
          'user-agent': 'planted-user-agent',
          'x-other': 'planted-header',
          referer: 'https://squadzr.app/planted-referer',
          'sentry-trace': `${'b'.repeat(32)}-${'c'.repeat(16)}-1`,
          baggage: `sentry-trace_id=${'b'.repeat(32)},sentry-release=planted-baggage`,
        },
      })
    }

    // Joining logs the failure and then rethrows it.
    await database.app.db.execute(sql`ALTER TABLE rooms RENAME TO rooms_gone`)
    await request('join', '/api/rooms/ABCDEF/join', { method: 'POST', headers: player.headers })
    await database.app.db.execute(sql`ALTER TABLE rooms_gone RENAME TO rooms`)

    await request('import', '/api/admin/catalog-import/runs', {
      method: 'POST',
      headers: admin.headers,
    })
    await vi.waitFor(
      () => expect(logLines().filter((line) => line.level === 50)).toHaveLength(4),
      10_000
    )
    await stop()
  })

  afterAll(closeWorld)

  it('answers as it would without Sentry', () => {
    expect(statuses).toEqual({
      health: [200],
      profile: [200],
      refused: [401, 404, 400],
      invite: [200],
      addresses: [403, 200, 200],
      room: [500, 500],
      join: [500],
      import: [202],
    })
  })

  it('sends one event per failure, and none for a 4xx', () => {
    expect(events().map((event) => event.transaction)).toEqual([
      'POST /api/rooms',
      'POST /api/rooms',
      'POST /api/rooms/:code/join',
      'POST /api/admin/catalog-import/runs',
    ])
    // The import runs on after its request was answered.
    expect(events().at(-1)).not.toHaveProperty('contexts.request')
  })

  it('sends the route, trace and release of a failure, and its stack', () => {
    const [event] = events()
    expect(event).toMatchObject({
      release: REVISION,
      environment: 'production',
      level: 'error',
      transaction: 'POST /api/rooms',
      contexts: {
        trace: { trace_id: expect.stringMatching(/^[0-9a-f]{32}$/) },
        request: { method: 'POST', path: '/api/rooms', statusCode: 500 },
      },
    })
    expect(event!.exception.values.at(-1)!.value).toBe('Unhandled error (P0001)')
    // Bun gives a PostgreSQL error the driver's frames at most, so the import's error shows the stack.
    const frames = events().at(-1)!.exception.values.at(-1)!.stacktrace!.frames
    expect(frames.at(-1)!.filename).toMatch(/igdb-client\.ts$/)
  })

  it('sends the line and one span of each request, health checks and upgrades aside', () => {
    const lines = api!.logLines().filter((line) => line.msg === 'request completed')
    const logs = batched<{ body: string; attributes: SentAttributes }>('log').map((log) => ({
      body: log.body,
      ...valuesOf(log.attributes),
    }))
    const spans = batched<{ name: string; attributes: SentAttributes }>('span')

    const answered = Object.values(statuses).flat().length - statuses.health!.length
    expect(lines).toHaveLength(answered)
    expect(logs).toHaveLength(answered)
    expect(spans).toHaveLength(answered)
    expect(logs[0]).toMatchObject({
      body: 'request completed',
      method: 'GET',
      route: '/api/users/:id/profile',
      path: `/api/users/${player.id}/profile`,
      statusCode: 200,
      durationMs: lines[0]!.durationMs,
      reqId: lines[0]!.reqId,
      userId: player.id,
      'sentry.release': REVISION,
    })
    expect(spans[0]!.name).toBe('GET /api/users/:id/profile')
    expect(valuesOf(spans[0]!.attributes)).toMatchObject({
      'http.route': '/api/users/:id/profile',
      'http.response.status_code': 200,
      'sentry.op': 'http.server',
    })
  })

  it('writes the address of every finished request to stdout alone', () => {
    const lines = api!.logLines().filter((line) => line.msg === 'request completed')

    // The visitor's address stays on the host, for abuse investigation.
    expect(
      lines.filter((line) => line.path === '/api/games').map((line) => line.remoteAddress)
    ).toEqual([CLIENT_IP, '198.51.100.44', '198.51.100.44', CLIENT_IP])
    expect(lines.every((line) => typeof line.remoteAddress === 'string')).toBe(true)
    expect(network.envelopes.join('\n')).not.toMatch(/198\.51\.100|203\.0\.113|remoteAddress/)
  })

  it('sends none of the planted values in any error, log or span', () => {
    const sent = network.envelopes
      .join('\n')
      // The fake ingest's own address is the `host` header of each envelope request.
      .replaceAll(new URL(network.origin).host, '')

    expect(sent).toContain('"path":{"value":"/api/discord/invites/:code"')
    for (const planted of [
      'planted',
      EDGE_TOKEN,
      '127.0.0.1:',
      'session_token',
      'Planted Name',
      '@squadzr.test',
      'postgresql://',
      'with_counts',
      'breadcrumbs',
      'b'.repeat(32),
    ]) {
      expect(sent).not.toContain(planted)
    }
  })

  it('sends no trace headers to other hosts', () => {
    expect(network.outbound.map((request) => request.host)).toEqual(
      expect.arrayContaining([
        'discord.com',
        'id.twitch.tv',
        'api.igdb.com',
        'api.twitch.tv',
        'api.steampowered.com',
      ])
    )
    for (const { headers } of network.outbound) {
      expect(Object.keys(headers)).not.toContain('sentry-trace')
      expect(Object.keys(headers)).not.toContain('baggage')
      expect(Object.keys(headers)).not.toContain('traceparent')
    }
  })
})

describe('Discord sign-in', () => {
  beforeEach(openWorld)
  afterEach(closeWorld)

  /** Better Auth's limit is 3 sign-ins per address, so each request here comes from its own. */
  let lastAddress = 0
  const fromNewAddress = () => ({ 'x-forwarded-for': `198.51.100.${++lastAddress}` })

  /** Starts a sign-in as the client does, and returns what the browser brings back from Discord. */
  async function begin(urls: Record<string, string> = {}) {
    const response = await fetch(`${api!.url}/api/auth/sign-in/social`, {
      method: 'POST',
      headers: { ...fromNewAddress(), origin: CLIENT_ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'discord', callbackURL: `${CLIENT_ORIGIN}/`, ...urls }),
    })
    if (response.status !== 200) return { status: response.status, state: '', cookie: '' }
    const { url } = (await response.json()) as { url: string }
    const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(';')[0])
    const state = new URL(url).searchParams.get('state')!
    return { status: response.status, state, cookie: cookies.join('; ') }
  }

  /** Where the callback sends the browser, or the status when it sends it nowhere. */
  async function visit(path: string, init: RequestInit = {}): Promise<string | number> {
    const response = await fetch(`${api!.url}/api/auth${path}`, {
      ...init,
      headers: { ...fromNewAddress(), ...init.headers },
      redirect: 'manual',
    })
    return response.headers.get('location') ?? response.status
  }

  async function finish(
    query = 'code=planted',
    urls?: Record<string, string>,
    provider = 'discord'
  ) {
    const { state, cookie } = await begin(urls)
    return visit(`/callback/${provider}?${query}&state=${state}`, { headers: { cookie } })
  }

  it('sends no event for anything a visitor can send, or for a sign-in that succeeds', async () => {
    const { stop } = await start()
    const claimsFailure = `${CLIENT_ORIGIN}/?error=internal_server_error`
    const json = { 'content-type': 'application/json' }
    const post = (body: unknown) => ({ method: 'POST', headers: json, body: JSON.stringify(body) })

    // A visitor who names a failure in the callback, or in an address the callback redirects to.
    expect(await visit('/callback/discord', post({ error: 'internal_server_error' }))).toContain(
      'error=internal_server_error'
    )
    expect(await finish('error=internal_server_error')).toContain('error=internal_server_error')
    expect(await finish('', { errorCallbackURL: claimsFailure })).toContain('error=no_code')
    expect(await finish('code=planted', {}, 'notaprovider')).toContain('oauth_provider_not_found')
    expect(await finish('code=planted', { callbackURL: claimsFailure })).toBe(claimsFailure)

    // Values the database or the parser refuses.
    expect(await visit('/callback/discord?code=planted&state=%00')).toContain('error=')
    expect(await visit('/callback/discord', post({ code: 1, state: {} }))).toBe(400)
    expect(await visit('/reset-password', post({ newPassword: 'x'.repeat(9), token: '\0' }))).toBe(
      500
    )
    expect(await visitWithHost('[')).toBeLessThan(500)

    // Refusals.
    const discordRefuses = { status: 400, body: { error: 'invalid_grant' } }
    expect(
      await network.answering('discord.com/api/oauth2/token', discordRefuses, () => finish())
    ).toContain('error=invalid_code')
    expect(await finish('error=access_denied')).toContain('error=access_denied')
    const { state } = await begin()
    expect(await visit(`/callback/discord?code=planted&state=${state}`)).toContain('error=')
    const expired = await begin()
    await database.app.db.execute(
      sql`UPDATE verification SET value = jsonb_set(value::jsonb, '{expiresAt}', '0')::text`
    )
    expect(
      await visit(`/callback/discord?code=planted&state=${expired.state}`, {
        headers: { cookie: expired.cookie },
      })
    ).toContain('error=')
    expect(await visit('/callback/discord?code=planted&state=forged')).toContain('error=')
    expect(await visit('/callback/discord?code=planted')).toContain('/api/auth/error?')
    expect(await visit('/nowhere')).toBe(404)

    expect(await finish()).toBe(`${CLIENT_ORIGIN}/`)
    await stop()

    expect(events()).toEqual([])
    expect(network.items('log')).not.toHaveLength(0)
  })

  it('logs each failure of the server or of Discord once, and sends 5 without hiding other errors', async () => {
    const player = await signIn(database)
    const { url, stop, logLines } = await start()
    const { db } = database.app
    const without = async (table: string, act: () => Promise<unknown>) => {
      await db.execute(sql.raw(`ALTER TABLE "${table}" RENAME TO gone`))
      const result = await act()
      await db.execute(sql.raw(`ALTER TABLE gone RENAME TO "${table}"`))
      return result
    }
    const refusingWrites = async (table: string, act: () => Promise<unknown>) => {
      await db.execute(
        sql.raw(`ALTER TABLE "${table}" ADD CONSTRAINT refuse CHECK (id = '') NOT VALID`)
      )
      const result = await act()
      await db.execute(sql.raw(`ALTER TABLE "${table}" DROP CONSTRAINT refuse`))
      return result
    }
    const answers = (address: string, status: number, body: unknown = {}) =>
      network.answering(address, { status, body }, () => finish())

    expect(await without('verification', async () => (await begin()).status)).toBe(500)
    expect(
      await answers('discord.com/api/oauth2/token', 401, { error: 'invalid_client' })
    ).toContain('error=invalid_code')
    expect(await answers('discord.com/api/users/@me', 500)).toContain('unable_to_get_user_info')
    expect(await without('account', finish)).toContain('error=internal_server_error')
    expect(await refusingWrites('user', finish)).toContain('error=unable_to_create_user')
    expect(await refusingWrites('session', finish)).toBe(500)
    // The account exists now, so this sign-in updates it.
    expect(await refusingWrites('user', finish)).toBe(500)
    const readSession = async (path: string) =>
      (await fetch(`${url}${path}`, { headers: player.headers })).status
    expect(await without('session', () => readSession('/api/auth/get-session'))).toBe(500)
    expect(await without('session', () => readSession('/api/users/me'))).toBe(500)
    await stop()

    const refusedWrite = (table: string) =>
      `new row for relation "${table}" violates check constraint "refuse" (23514)`
    const missing = (table: string) => `relation "${table}" does not exist (42P01)`
    // Better Auth's own error, which the request's error handler logs; the cause is a warning on stdout.
    const outsideSignIn = 'Failed to get session'
    const causes = [
      missing('verification'),
      'Discord refused the token request with status 401',
      'Unable to get user info',
      missing('account'),
      refusedWrite('user'),
      refusedWrite('session'),
      refusedWrite('user'),
      missing('session'),
    ]
    const logged = logLines().filter((line) => line.level === 50)
    const messages = logged.map((line) => (line.err as { message: string }).message)
    expect(messages).toHaveLength(9)
    messages.forEach((message, i) => expect([...causes, outsideSignIn][i]).toContain(message))
    expect(events().map((event) => event.exception.values.at(-1)!.value)).toEqual([
      ...causes.slice(0, 5),
      outsideSignIn,
    ])
    const cap = { level: 40, kind: 'auth events', limit: 5 }
    expect(logLines().filter((line) => String(line.msg).startsWith('Sentry'))).toEqual([
      expect.objectContaining({ ...cap, msg: 'Sentry hourly cap reached' }),
      expect.objectContaining({ ...cap, msg: 'Sentry hourly cap total', dropped: 3 }),
    ])
    expect(events()[0]).toMatchObject({
      transaction: 'POST /api/auth/*',
      contexts: {
        request: { method: 'POST', path: '/api/auth/sign-in/social' },
        log: { line: 'Better Auth failed a request' },
      },
    })
    expect(network.envelopes.join('\n')).not.toContain('planted')
  })
})

/** `fetch` does not let a caller choose the Host header. */
async function visitWithHost(host: string): Promise<number> {
  const { hostname, port } = new URL(api!.url)
  const sent = httpGet({ hostname, port, path: '/api/auth/get-session', headers: { host } })
  const [response] = (await once(sent, 'response')) as [IncomingMessage]
  response.resume()
  return response.statusCode!
}

describe('limits, kill switch and failures of Sentry itself', () => {
  beforeEach(openWorld)
  afterEach(closeWorld)

  it('caps events per hour, telling stdout alone about the dropped ones', async () => {
    await breakRoomCreation()
    const init = await failingRoomRequest()
    const { url, stop, logLines } = await start()

    for (let i = 0; i < 105; i++) await fetch(`${url}/api/rooms`, init)
    await stop()

    expect(network.items('event')).toHaveLength(100)
    const cap = { level: 40, kind: 'events', limit: 100 }
    expect(logLines().filter((line) => String(line.msg).startsWith('Sentry'))).toEqual([
      expect.objectContaining({ ...cap, msg: 'Sentry hourly cap reached' }),
      expect.objectContaining({ ...cap, msg: 'Sentry hourly cap total', dropped: 5 }),
    ])
    expect(network.envelopes.join('\n')).not.toContain('hourly cap')
  })

  it('sends nothing and does not load the SDK without a DSN', async () => {
    await breakRoomCreation()
    const init = await failingRoomRequest()
    const { url, stop } = await start({ SENTRY_DSN: '' })

    expect((await fetch(`${url}/api/rooms`, init)).status).toBe(500)
    expect((await stop()).code).toBe(0)

    expect(network.envelopes).toEqual([])
  })

  it.each(['hanging', 'unreachable'])(
    'answers, starts and stops as before with a %s endpoint',
    async (kind) => {
      await network.close()
      network = await startFakeNetwork({ hang: true })
      await breakRoomCreation()
      const init = await failingRoomRequest()
      // Nothing listens on port 1.
      const { url, stop } = await start(
        kind === 'unreachable' ? { SENTRY_DSN: 'http://publickey@127.0.0.1:1/1' } : {}
      )

      const startedAt = Date.now()
      expect((await fetch(`${url}/api/rooms`, init)).status).toBe(500)
      expect((await fetch(`${url}/api/games`)).status).toBe(200)
      expect(Date.now() - startedAt).toBeLessThan(1_500)

      const { code, ms } = await stop()
      expect(code).toBe(0)
      expect(ms).toBeLessThan(5_000)
    }
  )
})
