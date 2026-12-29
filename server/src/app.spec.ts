import { Writable } from 'node:stream'
import { setImmediate } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApp, defaultLogger } from './app'
import type { FastifyInstance } from 'fastify'
import type { Env } from '@config/env'
import { parseEnv } from '@config/env'
import { TEST_AUTH_SECRET } from '@test/harness/test-server'

const SECRET_CODE = 's3cr3t-oauth-code'
const SECRET_STATE = 's3cr3t-oauth-state'
const CALLBACK_URL = `/api/auth/callback/discord?code=${SECRET_CODE}&state=${SECRET_STATE}`

function logEnv(revision?: string): Env {
  return parseEnv({
    NODE_ENV: 'production',
    SQUADZR_REVISION: revision,
    // `trace` so the no-leak assertion covers every level the logger can emit.
    LOG_LEVEL: 'trace',
    // Never connected: this spec only exercises database-free routes.
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:1/log-capture',
    BETTER_AUTH_SECRET: TEST_AUTH_SECRET,
    BETTER_AUTH_URL: 'http://localhost:3000',
    CORS_ORIGIN: 'http://localhost:5173',
    DISCORD_CLIENT_ID: 'integration-test-client-id',
    DISCORD_CLIENT_SECRET: 'integration-test-client-secret',
  })
}

interface CapturedLine {
  level: number
  reqId?: string
  method?: string
  route?: string
  path?: string
  statusCode?: number
  durationMs?: number
  msg?: string
}

/**
 * Builds a fully wired app whose logger writes into memory. The logger options
 * come from `defaultLogger` itself (the same wiring the server uses), with
 * `NODE_ENV: 'production'` so no pretty transport competes with the stream.
 */
async function startLogCapture(): Promise<{ app: FastifyInstance; lines: CapturedLine[] }> {
  const env = logEnv()
  const lines: CapturedLine[] = []
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(JSON.parse(chunk.toString()) as CapturedLine)
      callback()
    },
  })

  const app = await buildApp({ env, logger: { ...defaultLogger(env), stream } })
  await app.ready()
  return { app, lines }
}

/** Asserts a text blob never observed the query string, its values or separators. */
function expectNoQueryLeakIn(text: string): void {
  for (const leak of [SECRET_CODE, SECRET_STATE, '?code=', '?state=', '&state=']) {
    expect(text).not.toContain(leak)
  }
}

describe('rolling shutdown', () => {
  it('finishes an in-flight HTTP response before closing the listener', async () => {
    const app = await buildApp({ env: logEnv(), logger: false })
    const started = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    app.get('/in-flight', async () => {
      started.resolve()
      await release.promise
      return 'finished'
    })

    const address = await app.listen({ host: '127.0.0.1', port: 0 })
    try {
      const response = fetch(`${address}/in-flight`).then((result) => result.text())
      await started.promise
      await Promise.all([
        app.close(),
        setImmediate().then(() => release.resolve()),
        expect(response).resolves.toBe('finished'),
      ])
    } finally {
      release.resolve()
      await app.close()
    }
  })
})

describe('deployment revision', () => {
  it('only adds the deployed commit to health responses', async () => {
    const revision = 'ab'.repeat(20)
    const app = await buildApp({ env: logEnv(revision), logger: false })
    try {
      const health = await app.inject('/health')
      const other = await app.inject('/missing')
      expect(health.headers['x-squadzr-revision']).toBe(revision)
      expect(other.headers['x-squadzr-revision']).toBeUndefined()
    } finally {
      await app.close()
    }
  })

  it('rejects malformed revisions before they can become response headers', () => {
    expect(() => logEnv('main')).toThrow('SQUADZR_REVISION')
  })
})

describe('server request log (defaultLogger serializer)', () => {
  let capture: { app: FastifyInstance; lines: CapturedLine[] } | undefined
  let consoleErrors: unknown[][]

  beforeEach(() => {
    // Better Auth logs failed state parsing through its own console logger;
    // capture it so no query-string value can slip through that channel either.
    consoleErrors = []
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      consoleErrors.push(args)
    })
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  })

  afterEach(async () => {
    if (capture) {
      await capture.app.close()
      capture = undefined
    }
    vi.restoreAllMocks()
  })

  /** Asserts no captured channel observed the query string, its values or separators. */
  function expectNoQueryLeak(): void {
    expectNoQueryLeakIn(JSON.stringify(capture?.lines))
    for (const args of consoleErrors) {
      expectNoQueryLeakIn(String(args))
    }
  }

  it('writes one path-only line for a request', async () => {
    capture = await startLogCapture()

    const response = await capture.app.inject({ method: 'GET', url: CALLBACK_URL })

    const completed = capture.lines.filter((line) => line.msg === 'request completed')
    expect(completed).toEqual([
      expect.objectContaining({
        reqId: expect.any(String),
        method: 'GET',
        route: '/api/auth/*',
        path: '/api/auth/callback/discord',
        statusCode: response.statusCode,
        durationMs: expect.any(Number),
      }),
    ])
    expect(capture.lines.filter((line) => line.msg === 'incoming request')).toEqual([])
    expectNoQueryLeak()
  })

  it('logs a health check only when it fails', async () => {
    capture = await startLogCapture()

    expect((await capture.app.inject('/health')).statusCode).toBe(200)
    // No database listens on this app's port.
    expect((await capture.app.inject('/health/ready')).statusCode).toBe(503)

    expect(capture.lines.filter((line) => line.msg === 'request completed')).toEqual([
      expect.objectContaining({ route: '/health/ready', statusCode: 503 }),
    ])
  })

  it('never logs the query string or its values on any route at any level', async () => {
    capture = await startLogCapture()

    const health = await capture.app.inject({
      method: 'GET',
      url: `/health?code=${SECRET_CODE}&state=${SECRET_STATE}`,
    })
    await capture.app.inject({ method: 'GET', url: CALLBACK_URL })
    await capture.app.inject({ method: 'GET', url: `/nowhere?code=${SECRET_CODE}` })

    expect(health.statusCode).toBe(200)
    expect(
      capture.lines.filter((line) => line.msg === 'request completed').map((line) => line.path)
    ).toEqual(['/api/auth/callback/discord', '/nowhere'])

    expectNoQueryLeak()
  })
})
