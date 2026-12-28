import Fastify, { type FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import errorHandlerPlugin from '@infrastructure/plugins/error-handler.plugin'
import requestLogPlugin, { REQUEST_COMPLETED } from '@infrastructure/plugins/request-log.plugin'
import { IgdbRequestError } from '@infrastructure/igdb/igdb-client'
import { startSentry, type Observability } from './sentry'

// The instrumentation module itself, with a fake transport. `tests/integration/sentry.test.ts` runs the
// production entry point.

const sent: string[] = []
const stdout: string[] = []
let sentry: Observability
let app: FastifyInstance
/** What `GET /fail` throws. */
let failure: unknown

interface SentException {
  type: string
  value: string
  stacktrace?: { frames: unknown[] }
}

/** The payloads of one kind, from envelopes shaped `[header, [[itemHeader, payload], …]]`. */
function payloads<T>(type: string): T[] {
  return sent.flatMap((envelope) => {
    const [, items] = JSON.parse(envelope) as [unknown, [{ type: string }, T][]]
    return items.filter(([header]) => header.type === type).map(([, payload]) => payload)
  })
}

async function reported(error: unknown): Promise<SentException[]> {
  failure = error
  expect((await app.inject('/fail')).statusCode).toBe(500)
  const events = payloads<{ exception: { values: SentException[] } }>('event')
  expect(events).toHaveLength(1)
  return events[0]!.exception.values
}

beforeAll(async () => {
  sentry = startSentry(
    'http://publickey@127.0.0.1:1/1',
    { NODE_ENV: 'production', SENTRY_TRACES_SAMPLE_RATE: 0, SQUADZR_REVISION: 'a'.repeat(40) },
    () => ({
      send: async (envelope) => {
        sent.push(JSON.stringify(envelope))
        return {}
      },
      flush: async () => true,
    })
  )
  app = Fastify({
    disableRequestLogging: true,
    logger: { level: 'info', stream: { write: (line: string) => void stdout.push(line) } },
  })
  await app.register(requestLogPlugin)
  await app.register(errorHandlerPlugin, { config: { NODE_ENV: 'production' } })
  for (const url of ['/fail', '/api/discord/invites/:code']) {
    app.get(url, async () => {
      throw failure
    })
  }
})

beforeEach(() => {
  sent.length = 0
  stdout.length = 0
})

afterAll(async () => {
  await app.close()
  await sentry.close()
})

const databaseError = (code: string, message: string) =>
  Object.assign(new Error(message), {
    severity: 'ERROR',
    code,
    detail: 'Key (email)=(planted-detail) already exists.',
    where: 'planted-where',
  })

describe('what an event says about its error', () => {
  it('keeps the message, code and stack of a database error, and not its detail', async () => {
    const message = 'duplicate key value violates unique constraint "user_email_unique"'
    const [exception] = await reported(databaseError('23505', message))

    expect(exception).toMatchObject({ value: `${message} (23505)` })
    expect(exception!.stacktrace!.frames).not.toHaveLength(0)
    expect(sent.join()).not.toContain('planted')
    // The full error stays on stdout.
    expect(stdout.join()).toContain('planted-detail')
  })

  it.each([
    ['a refused value', databaseError('22P02', 'invalid input syntax for type uuid: "planted"')],
    ['query parameters', new Error('Failed query: select $1\nparams: planted')],
    ['a params field', Object.assign(new Error('planted'), { params: ['planted'] })],
    ['unread JSON', new SyntaxError('JSON Parse error: Unexpected identifier "planted"')],
  ])('drops a message that embeds %s', async (_kind, error) => {
    const [exception] = await reported(error)

    expect(exception!.value).toMatch(/^Unhandled error/)
    expect(sent.join()).not.toContain('planted')
  })

  it('drops the response body and the query string of an upstream error', async () => {
    const url = 'https://api.igdb.com/v4/games'
    const [exception] = await reported(
      new IgdbRequestError(`${url}?q=planted`, 400, '{"body":"planted"}')
    )

    expect(exception!.value).toBe(`IGDB request to ${url} failed with status 400`)
    expect(sent.join()).not.toContain('planted')
  })

  it('applies the same rules to every cause', async () => {
    const values = await reported(
      new Error('Could not save', {
        cause: new Error('Failed query: insert\nparams: planted', {
          cause: databaseError('P0001', 'planted'),
        }),
      })
    )

    expect(values.map(({ value }) => value).sort()).toEqual([
      'Could not save',
      'Unhandled error',
      'Unhandled error (P0001)',
    ])
    expect(sent.join()).not.toContain('planted')
  })

  it('drops a message that repeats the text of its cause', async () => {
    const cause = databaseError('P0001', 'planted')
    const values = await reported(new Error(`Could not save: ${cause.message}`, { cause }))

    expect(values).toHaveLength(2)
    expect(sent.join()).not.toContain('planted')
  })

  it('removes addresses, credentials and quoted text from any other message', async () => {
    const [exception] = await reported(
      new TypeError(
        'connect to postgresql://planted:planted@db/x from 203.0.113.9 or 2001:db8::1 for planted@example.com: "planted" at 10:20:30'
      )
    )

    expect(exception!.value).toBe(
      'connect to postgresql://db/x from [ip] or [ip] for [email]: "…" at 10:20:30'
    )
  })

  it.each([
    [
      'connect failed: postgresql://u:pl/an@ted@db.internal:5432/app?password=planted',
      'connect failed: postgresql://db.internal:5432/app',
    ],
    ['closed wss://api.squadzr.app/ws#planted now', 'closed wss://api.squadzr.app/ws now'],
    ["Unexpected token 'planted' in header", "Unexpected token '…' in header"],
    [
      "can't read the users' key='planted' or ('O'planted')",
      "can't read the users' key='…' or ('…')",
    ],
    ['cut off at "planted', 'cut off at "…"'],
    ["cut off at 'planted", "cut off at '…'"],
    [
      'no answer from https://discord.com/api/v10/invites/planted or discord.gg/planted',
      'no answer from https://discord.com/api/v10/invites/[code] or discord.gg/[code]',
    ],
    [
      "null is not an object (evaluating 'null[0]') for 'planted' ok",
      "null is not an object (evaluating '…') for '…' ok",
    ],
    [
      "undefined is not a function (evaluating 'foo()') for 'planted' ok",
      "undefined is not a function (evaluating '…') for '…' ok",
    ],
  ])('redacts %j', async (message, expected) => {
    expect((await reported(new Error(message)))[0]!.value).toBe(expected)
    expect(sent.join()).not.toContain('planted')
  })

  it('names an error logged without an error object by its line', async () => {
    app.log.error({ category: 'planted' }, 'Realtime maintenance failed')

    const events = payloads<{ exception: { values: SentException[] } }>('event')
    expect(events.map((event) => event.exception.values.map(({ value }) => value))).toEqual([
      ['Realtime maintenance failed'],
    ])
    expect(sent.join()).not.toContain('planted')
  })
})

it('sends no event for a 4xx outside production, where the error handler logs it', async () => {
  const development = Fastify({
    disableRequestLogging: true,
    logger: { level: 'info', stream: { write: (line: string) => void stdout.push(line) } },
  })
  await development.register(errorHandlerPlugin, { config: { NODE_ENV: 'test' } })
  development.get('/refuse', async () => {
    throw Object.assign(new Error('Refused'), { statusCode: 400 })
  })

  expect((await development.inject('/refuse')).statusCode).toBe(400)
  await development.close()

  expect(stdout.join()).toContain('"level":50')
  expect(payloads('event')).toEqual([])
})

it.each(['/api/discord/invites/planted?x=1', '/api/discord/%69nvites/planted'])(
  'sends the route pattern in place of a path with an invite code: %s',
  async (url) => {
    failure = new Error('No answer')
    expect((await app.inject(url)).statusCode).toBe(500)

    expect(payloads('event')).toEqual([
      expect.objectContaining({
        contexts: expect.objectContaining({
          request: { method: 'GET', path: '/api/discord/invites/:code', statusCode: 500 },
        }),
      }),
    ])
    expect(sent.join()).not.toContain('planted')
  }
)

// Last: it uses up the hour's log records.
it('sends at most 20,000 log records per hour, and no other line', async () => {
  app.log.info('planted-line')
  for (let i = 0; i < 20_003; i++) app.log.info({ method: 'GET' }, REQUEST_COMPLETED)
  await sentry.close()

  // The tests above already sent one record per request.
  const records = payloads<{ items: unknown[] }>('log').flatMap(({ items }) => items)
  expect(records.length).toBeLessThanOrEqual(20_000)
  const capLines = stdout
    .map((line) => JSON.parse(line) as { msg: string; kind?: string; dropped?: number })
    .filter(({ msg }) => msg.startsWith('Sentry'))
  expect(capLines).toEqual([
    expect.objectContaining({ msg: 'Sentry hourly cap reached', kind: 'logs' }),
    expect.objectContaining({ msg: 'Sentry hourly cap total', kind: 'logs' }),
  ])
  expect(records.length + capLines[1]!.dropped!).toBeGreaterThanOrEqual(20_003)
  expect(sent.join()).not.toMatch(/planted|hourly cap/)
})
