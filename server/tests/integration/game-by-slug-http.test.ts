import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { gameBySlugResponseSchema, gameResponseSchema } from '@squadzr/schemas'
import { signIn } from '@test/harness/auth'
import { FakeClock } from '@test/harness/clock'
import { createRoom, get, insertGame, setRoomLifecycle } from '@test/harness/rooms'
import { buildTestServer, type TestServer } from '@test/harness/test-server'

// #210: public lookup of a Listed Game by slug, returning the Popular Game shape
// (`game`, `openSquadCount`, `topTags`) wrapped as `{ game }`.

const NOW = new Date('2031-06-01T12:00:00Z')
const DAY_MS = 24 * 60 * 60_000

let server: TestServer

beforeEach(async () => {
  server = await buildTestServer({}, { clock: new FakeClock(NOW) })
})

afterEach(async () => {
  await server.close()
})

async function openSquad(gameId: string, tags: string[] = [], platform?: 'pc') {
  const host = await signIn(server, 'Host')
  return createRoom(server, host, { gameId, tags, platform })
}

async function expiredSquad(gameId: string, tags: string[] = [], platform?: 'pc') {
  const room = await openSquad(gameId, tags, platform)
  await setRoomLifecycle(server, room.id, {
    createdAt: new Date(NOW.getTime() - 2 * DAY_MS),
    lastActivityAt: new Date(NOW.getTime() - DAY_MS - 1),
    readyAt: null,
  })
  return room
}

async function readySquad(gameId: string, tags: string[] = [], platform?: 'pc') {
  const room = await openSquad(gameId, tags, platform)
  await setRoomLifecycle(server, room.id, {
    createdAt: new Date(NOW.getTime() - 60_000),
    lastActivityAt: new Date(NOW.getTime() - 30_000),
    readyAt: new Date(NOW.getTime() - 10_000),
  })
  return room
}

describe('GET /api/games/slug/:slug', () => {
  it('returns a Listed Game with its open squad count and top three tags to anonymous visitors', async () => {
    const game = await insertGame(server, {
      name: 'Counter-Strike 2',
      slug: 'counter-strike-2',
      genres: [{ slug: 'shooter', name: 'Shooter' }],
      platforms: ['pc'],
    })

    await openSquad(game.id, ['ranked', 'chill'], 'pc')
    await openSquad(game.id, ['ranked', 'casual'], 'pc')
    await openSquad(game.id, ['chill', 'casual'], 'pc')
    await openSquad(game.id, ['ranked', 'ranked', 'duo'], 'pc')
    await readySquad(game.id, ['aaa'], 'pc')
    await expiredSquad(game.id, ['zzz'], 'pc')

    const response = await get(server, '/api/games/slug/counter-strike-2')

    expect(response.statusCode, response.body).toBe(200)
    expect(gameBySlugResponseSchema.parse(response.json())).toEqual({
      game: {
        game,
        openSquadCount: 4,
        topTags: ['ranked', 'casual', 'chill'],
      },
    })
  })

  it('returns zero open squads and empty tags when the game has no open squads', async () => {
    const game = await insertGame(server, { slug: 'quiet-game' })

    const response = await get(server, '/api/games/slug/quiet-game')

    expect(response.statusCode, response.body).toBe(200)
    expect(gameBySlugResponseSchema.parse(response.json())).toEqual({
      game: {
        game,
        openSquadCount: 0,
        topTags: [],
      },
    })
  })

  it('trims surrounding whitespace on the slug parameter', async () => {
    const game = await insertGame(server, { slug: 'dota-2' })

    const response = await get(server, '/api/games/slug/%20dota-2%20')

    expect(response.statusCode, response.body).toBe(200)
    expect(gameBySlugResponseSchema.parse(response.json()).game.game.id).toBe(game.id)
  })

  it('picks the Listed Game with the highest popularity when several games share a slug', async () => {
    await insertGame(server, {
      name: 'Delisted Giant',
      slug: 'doom',
      popularity: 10_000,
      listed: false,
    })
    await insertGame(server, { name: 'Older Doom', slug: 'doom', popularity: 100 })
    const winner = await insertGame(server, { name: 'Main Doom', slug: 'doom', popularity: 900 })

    const response = await get(server, '/api/games/slug/doom')

    expect(response.statusCode, response.body).toBe(200)
    expect(gameBySlugResponseSchema.parse(response.json()).game.game.id).toBe(winner.id)
  })

  it('breaks an equal-popularity tie among Listed Games by the lowest id', async () => {
    const first = await insertGame(server, { name: 'Doom A', slug: 'doom', popularity: 500 })
    const second = await insertGame(server, { name: 'Doom B', slug: 'doom', popularity: 500 })
    const expectedId = first.id < second.id ? first.id : second.id

    const response = await get(server, '/api/games/slug/doom')

    expect(response.statusCode, response.body).toBe(200)
    expect(gameBySlugResponseSchema.parse(response.json()).game.game.id).toBe(expectedId)
  })

  it('answers 404 GAME_NOT_FOUND for a delisted-only slug', async () => {
    await insertGame(server, { slug: 'retired-game', listed: false })

    const response = await get(server, '/api/games/slug/retired-game')

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({
      error: 'GAME_NOT_FOUND',
      message: 'Game "retired-game" not found',
    })
  })

  it('answers 404 GAME_NOT_FOUND for an unknown slug', async () => {
    const response = await get(server, '/api/games/slug/does-not-exist')

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({
      error: 'GAME_NOT_FOUND',
      message: 'Game "does-not-exist" not found',
    })
  })

  it.each([
    ['uppercase characters', 'League-Of-Legends'],
    ['underscores', 'counter_strike'],
    ['spaces inside', 'counter%20strike'],
    ['non-ASCII characters', 'pok%C3%A9mon'],
    ['whitespace only', '%20%20%20'],
    ['more than 100 characters', 'a'.repeat(101)],
  ])('rejects %s with 400 VALIDATION_ERROR', async (_label, slug) => {
    const response = await get(server, `/api/games/slug/${slug}`)

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({
      error: 'VALIDATION_ERROR',
      message: expect.any(String),
    })
  })

  it('keeps GET /api/games/:id working alongside GET /api/games/slug/:slug', async () => {
    const game = await insertGame(server, { slug: 'valorant' })

    const byId = await get(server, `/api/games/${game.id}`)
    expect(byId.statusCode).toBe(200)
    expect(gameResponseSchema.parse(byId.json())).toEqual({ game })
  })
})
