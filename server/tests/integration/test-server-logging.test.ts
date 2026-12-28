import { afterEach, expect, it } from 'vitest'
import { signIn } from '@test/harness/auth'
import { createLogCapture } from '@test/harness/logging'
import { connect } from '@test/harness/realtime'
import { buildTestServer, type TestServer } from '@test/harness/test-server'

let server: TestServer | undefined

afterEach(async () => {
  await server?.close()
  server = undefined
})

interface RequestLine {
  msg?: string
  [field: string]: unknown
}

/** A server whose request lines are readable; test servers are quiet otherwise. */
async function startLogged() {
  const capture = createLogCapture('info')
  server = await buildTestServer({}, { logger: capture.logger })
  const completed = () =>
    capture.lines
      .map((line) => JSON.parse(line) as RequestLine)
      .filter((line) => line.msg === 'request completed')
  return { server, capture, completed }
}

it('writes one line per finished request, with the user only when a session was resolved', async () => {
  const { server, capture, completed } = await startLogged()
  const player = await signIn(server)

  await server.app.inject({
    method: 'GET',
    url: `/api/users/${player.id}/profile?probe=1`,
    headers: player.headers,
  })
  await server.app.inject({ method: 'GET', url: '/api/games?limit=1' })
  // Better Auth's own routes resolve no session for the API, and the log does not look one up.
  await server.app.inject({ method: 'GET', url: '/api/auth/get-session', headers: player.headers })
  await server.app.inject({ method: 'GET', url: '/nowhere?probe=1' })

  const base = { reqId: expect.any(String), durationMs: expect.any(Number), method: 'GET' }
  expect(completed()).toEqual([
    expect.objectContaining({
      ...base,
      route: '/api/users/:id/profile',
      path: `/api/users/${player.id}/profile`,
      statusCode: 200,
      userId: player.id,
    }),
    expect.objectContaining({ ...base, route: '/api/games', path: '/api/games', statusCode: 200 }),
    expect.objectContaining({ ...base, route: '/api/auth/*', path: '/api/auth/get-session' }),
    expect.objectContaining({ ...base, path: '/nowhere', statusCode: 404 }),
  ])
  expect(completed().map((line) => 'userId' in line)).toEqual([true, false, false, false])
  expect('route' in completed()[3]!).toBe(false)
  expect(capture.lines.join('\n')).not.toContain('incoming request')
  expect(capture.lines.join('\n')).not.toContain('probe')
})

// The in-memory upgrade has no socket and so no peer address: the request log must not read one.
it('serves a WebSocket upgrade, which is not a finished request', async () => {
  const { server, completed } = await startLogged()

  const session = await connect(server)
  session.client.terminate()
  await session.serverClosed

  expect(session.protocol.type).toBe('protocol')
  expect(completed()).toEqual([])
})
