import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
const DATABASE_ERROR = 'planted-database-error'
const CLIENT_IP = '203.0.113.77'

let database: TestServer
let network: FakeNetwork
let api: ProductionProcess | undefined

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

async function failingRoomRequest(): Promise<{ init: RequestInit; userId: string }> {
  const player = await signIn(database, 'Planted Name')
  const game = await insertGame(database)
  return {
    userId: player.id,
    init: {
      method: 'POST',
      headers: { ...player.headers, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'planted-body',
        gameId: game.id,
        discordLink: 'https://discord.gg/plantedinvite',
      }),
    },
  }
}

beforeEach(async () => {
  database = await buildTestServer()
  network = await startFakeNetwork()
})

afterEach(async () => {
  await api?.kill()
  api = undefined
  await network.close()
  await database.close()
})

describe('privacy', () => {
  it('sends none of the planted values in any error, log or span', async () => {
    await breakRoomCreation()
    const { init } = await failingRoomRequest()
    const { url, stop, logLines } = await start({ EDGE_AUTH_TOKEN: EDGE_TOKEN })

    const response = await fetch(`${url}/api/rooms?secret=planted-query`, {
      ...init,
      headers: {
        ...init.headers,
        cookie: `${(init.headers as Record<string, string>).cookie}; other=planted-cookie`,
        authorization: 'Bearer planted-authorization',
        'x-squadzr-edge-auth': EDGE_TOKEN,
        'cf-connecting-ip': CLIENT_IP,
        'x-forwarded-for': CLIENT_IP,
        'user-agent': 'planted-user-agent',
        'x-other': 'planted-header',
        referer: 'https://squadzr.app/planted-referer',
        'sentry-trace': `${'b'.repeat(32)}-${'c'.repeat(16)}-1`,
        baggage: `sentry-trace_id=${'b'.repeat(32)},sentry-release=planted-baggage`,
      },
    })
    expect(response.status).toBe(500)
    // Creating the squad looked the invite up, with a query string.
    expect(network.outbound.map(({ host }) => host)).toEqual(['discord.com'])
    await stop()

    // The visitor's address stays on the host, for abuse investigation.
    expect(logLines()).toContainEqual(
      expect.objectContaining({ msg: 'request completed', remoteAddress: CLIENT_IP })
    )
    // All three kinds left, so the search below looks at real data.
    expect(network.items('event')).toHaveLength(1)
    expect(network.items('log')).not.toHaveLength(0)
    expect(network.items('span')).not.toHaveLength(0)
    const sent = network.envelopes.join('\n')
    for (const planted of [
      'planted',
      EDGE_TOKEN,
      CLIENT_IP,
      '127.0.0.1:',
      'session_token',
      'Planted Name',
      '@squadzr.test',
      'postgresql://',
      'with_counts',
      'breadcrumbs',
      'b'.repeat(32),
    ]) {
      expect(withoutIngestAddress(sent)).not.toContain(planted)
    }
  })
})

/** The fake ingest's own address is the `host` header of each envelope request, not something the API leaked. */
const withoutIngestAddress = (sent: string) =>
  sent.replaceAll(network.origin, '').replaceAll(new URL(network.origin).host, '')

describe('errors', () => {
  it('sends one event per unhandled route error, with route, stack, trace and release', async () => {
    await breakRoomCreation()
    const { init } = await failingRoomRequest()
    const { url, stop } = await start()

    // The same failure twice is two failures: neither is folded into the other.
    for (let i = 0; i < 2; i++) expect((await fetch(`${url}/api/rooms`, init)).status).toBe(500)
    await stop()

    const events = network.items('event')
    expect(events).toHaveLength(2)
    expect(events[0]).toMatchObject({
      release: REVISION,
      environment: 'production',
      level: 'error',
      transaction: 'POST /api/rooms',
      contexts: {
        trace: { trace_id: expect.stringMatching(/^[0-9a-f]{32}$/) },
        request: { method: 'POST', path: '/api/rooms', statusCode: 500 },
      },
    })
    const { values } = events[0]!.exception as {
      values: { value: string; stacktrace: { frames: { filename: string }[] } }[]
    }
    expect(values.at(-1)!.value).toBe('Unhandled error (P0001)')
    // Bun gives a PostgreSQL error the driver's frames only.
    expect(
      values.flatMap((value) => value.stacktrace?.frames ?? []).map((frame) => frame.filename)
    ).toContainEqual(expect.stringMatching(/pg.+client\.js$/))
  })

  it('sends one event for a failure that is logged and then rethrown', async () => {
    const player = await signIn(database)
    await database.app.db.execute(sql`ALTER TABLE rooms RENAME TO rooms_gone`)
    const { url, stop } = await start()

    const response = await fetch(`${url}/api/rooms/ABCDEF/join`, {
      method: 'POST',
      headers: player.headers,
    })
    await stop()

    expect(response.status).toBe(500)
    expect(network.items('event')).toHaveLength(1)
  })

  it('sends one event for an error background work logs, and no trace headers to other hosts', async () => {
    const admin = await signIn(database, 'Ada', { role: 'admin' })
    const { url, stop, logLines } = await start({
      IGDB_CLIENT_ID: 'fake-id',
      IGDB_CLIENT_SECRET: 'fake-secret',
    })

    await fetch(`${url}/api/discord/invites/squadzr`, { headers: admin.headers })
    const requested = await fetch(`${url}/api/admin/catalog-import/runs`, {
      method: 'POST',
      headers: admin.headers,
    })
    expect(requested.status).toBeLessThan(300)
    await vi.waitFor(
      () => expect(logLines().filter((line) => line.level === 50)).toHaveLength(1),
      10_000
    )
    await stop()

    expect(network.items('event')).toHaveLength(1)
    expect(network.items('event')[0]).not.toHaveProperty('contexts.request')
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

  it('sends one event for a failure Better Auth catches, and none for a refused sign-in', async () => {
    const { url, stop } = await start()
    const signInRequest = () =>
      fetch(`${url}/api/auth/sign-in/social`, {
        method: 'POST',
        headers: { origin: 'http://localhost:5173', 'content-type': 'application/json' },
        body: JSON.stringify({ provider: 'discord', callbackURL: 'http://localhost:5173/planted' }),
      })

    const refused = await fetch(`${url}/api/auth/callback/discord?code=planted&state=planted`, {
      redirect: 'manual',
    })
    expect(refused.headers.get('location')).toContain('error=please_restart_the_process')

    await database.app.db.execute(sql`ALTER TABLE verification RENAME TO verification_gone`)
    expect((await signInRequest()).status).toBe(500)
    await stop()

    const events = network.items('event')
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      transaction: 'POST /api/auth/*',
      contexts: {
        request: { method: 'POST', path: '/api/auth/sign-in/social' },
        log: { line: 'Better Auth failed a request' },
      },
    })
    expect(network.envelopes.join('\n')).not.toContain('planted')
  })

  it('sends none for a 4xx', async () => {
    const { url, stop } = await start()

    const statuses = []
    for (const path of ['/api/users/me', '/nowhere', '/api/games?limit=nope'])
      statuses.push((await fetch(`${url}${path}`)).status)
    await stop()

    expect(statuses).toEqual([401, 404, 400])
    expect(network.items('event')).toEqual([])
    expect(network.items('log')).not.toHaveLength(0)
  })

  it('caps events per hour, telling stdout alone about the dropped ones', async () => {
    await breakRoomCreation()
    const { init } = await failingRoomRequest()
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
})

interface SentAttributes {
  [key: string]: { value: unknown }
}

const valuesOf = (attributes: SentAttributes) =>
  Object.fromEntries(Object.entries(attributes).map(([key, { value }]) => [key, value]))

describe('request log and traces', () => {
  it('sends the request line and one span per request, health checks and upgrades aside', async () => {
    const player = await signIn(database)
    const { url, stop, logLines } = await start()

    await fetch(`${url}/health`)
    await fetch(`${url}/api/users/${player.id}/profile?a=1`, { headers: player.headers })
    const socket = new WebSocket(`${url.replace('http', 'ws')}/ws`)
    await new Promise((resolve) => socket.addEventListener('message', resolve, { once: true }))
    const closed = new Promise((resolve) => socket.addEventListener('close', resolve))
    socket.close()
    await closed
    await stop()

    const lines = logLines().filter((line) => line.msg === 'request completed')
    expect(lines).toHaveLength(1)
    const sentLogs = network
      .items('log')
      .flatMap((payload) => payload.items as { body: string; attributes: SentAttributes }[])
      .map((log) => ({ body: log.body, ...valuesOf(log.attributes) }))
    expect(sentLogs).toEqual([
      expect.objectContaining({
        body: 'request completed',
        method: 'GET',
        route: '/api/users/:id/profile',
        path: `/api/users/${player.id}/profile`,
        statusCode: 200,
        durationMs: lines[0]!.durationMs,
        reqId: lines[0]!.reqId,
        userId: player.id,
        'sentry.release': REVISION,
      }),
    ])

    const spans = network
      .items('span')
      .flatMap((payload) => payload.items as { name: string; attributes: SentAttributes }[])
    expect(spans).toHaveLength(1)
    expect(spans[0]!.name).toBe('GET /api/users/:id/profile')
    expect(valuesOf(spans[0]!.attributes)).toMatchObject({
      'http.route': '/api/users/:id/profile',
      'http.response.status_code': 200,
      'sentry.op': 'http.server',
    })
  })
})

describe('client address and invite codes', () => {
  it('writes the address of every finished request to stdout, and never sends it', async () => {
    const { url, stop, logLines } = await start({ EDGE_AUTH_TOKEN: EDGE_TOKEN })
    const edge = { 'x-squadzr-edge-auth': EDGE_TOKEN }
    const forwarded = { 'x-forwarded-for': '198.51.100.44' }

    const statuses = []
    for (const headers of [
      forwarded,
      { ...forwarded, ...edge, 'cf-connecting-ip': 'not-an-ip' },
      { ...forwarded, ...edge, 'cf-connecting-ip': CLIENT_IP },
    ]) {
      statuses.push((await fetch(`${url}/api/games`, { headers })).status)
    }
    await stop()

    expect(statuses).toEqual([403, 200, 200])
    const lines = logLines().filter((line) => line.msg === 'request completed')
    expect(lines.map((line) => line.remoteAddress)).toEqual([
      '198.51.100.44',
      '198.51.100.44',
      CLIENT_IP,
    ])
    expect(network.items('log')).not.toHaveLength(0)
    expect(network.envelopes.join('\n')).not.toMatch(/198\.51\.100|203\.0\.113|remoteAddress/)
  })

  it('sends the route pattern in place of a path that carries an invite code', async () => {
    const player = await signIn(database)
    const { url, stop } = await start()

    await fetch(`${url}/api/discord/invites/plantedcode`, { headers: player.headers })
    await stop()

    const sent = network.envelopes.join('\n')
    expect(sent).toContain('"path":{"value":"/api/discord/invites/:code"')
    expect(sent).not.toContain('plantedcode')
  })
})

describe('kill switch and failures of Sentry itself', () => {
  it('sends nothing and does not load the SDK without a DSN', async () => {
    await breakRoomCreation()
    const { init } = await failingRoomRequest()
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
      const { init } = await failingRoomRequest()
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
