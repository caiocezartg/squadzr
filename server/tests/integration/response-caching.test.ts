import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { signIn, type TestUser } from '@test/harness/auth'
import { createRoom, insertGame, joinAll } from '@test/harness/rooms'
import { buildTestServer, type TestServer } from '@test/harness/test-server'

// A browser reuses a stored answer on a Back or Forward navigation, so a stored read of a Squad would show
// the player the Lobby from before they joined it. No answer of the API may be stored.

let server: TestServer

beforeAll(async () => {
  server = await buildTestServer()
})

afterAll(() => server.close())

function cacheControl(url: string, viewer?: TestUser) {
  return server.app
    .inject({ method: 'GET', url, headers: viewer?.headers })
    .then(({ statusCode, headers }) => [statusCode, headers['cache-control']])
}

describe('response caching', () => {
  it("lets no browser store what depends on the viewer: a Squad, the viewer's Squads and the session", async () => {
    const [host, member] = [await signIn(server), await signIn(server)]
    const game = await insertGame(server)
    const room = await createRoom(server, host, { gameId: game.id })
    await joinAll(server, room.code, [member])

    for (const url of [`/api/rooms/${room.code}`, '/api/rooms/my', '/api/auth/get-session']) {
      expect(await cacheControl(url, member), url).toEqual([200, 'no-store'])
    }
  })

  it('lets no browser store a refusal or a missing route', async () => {
    expect(await cacheControl('/api/rooms/my')).toEqual([401, 'no-store'])
    expect(await cacheControl('/api/missing')).toEqual([404, 'no-store'])
  })
})
