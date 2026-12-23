import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { gameBySlugResponseSchema, gameResponseSchema } from '@squadzr/schemas'
import { signIn } from '@test/harness/auth'
import { FakeClock } from '@test/harness/clock'
import { createRoom, get, insertGame, setRoomLifecycle } from '@test/harness/rooms'
import { buildTestServer, type TestServer } from '@test/harness/test-server'
import { createMockGameDetails } from '@test/mocks'
import { DrizzleGameRepository } from '@infrastructure/repositories/drizzle-game.repository'
import { rankSimilarGames } from '@application/use-cases/game/rank-similar-games'
import type { GameDetails } from '@domain/entities/game.entity'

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

// #230: the details the Catalog Import stored, returned beside the game.
describe('GET /api/games/slug/:slug details', () => {
  const SHOOTER = { slug: 'shooter', name: 'Shooter' }
  const SPORT = { slug: 'sport', name: 'Sport' }

  async function importGame(
    igdbId: number,
    slug: string,
    { popularity = 100, genres = [SHOOTER], details = createMockGameDetails() }: ImportOptions = {}
  ) {
    const repository = new DrizzleGameRepository(server.app.db, server.app.clock)
    return repository.upsertByIgdbId({
      igdbId,
      name: `Game ${igdbId}`,
      slug,
      genres,
      platforms: ['pc'],
      aliases: [],
      coverUrl: `https://cdn.squadzr.test/${igdbId}.webp`,
      thumbnailUrl: `https://cdn.squadzr.test/${igdbId}-thumb.webp`,
      popularity,
      minPlayers: 2,
      maxPlayers: 5,
      featuredRank: null,
      details,
    })
  }

  interface ImportOptions {
    readonly popularity?: number
    readonly genres?: GameDetails['perspectives']
    readonly details?: GameDetails
  }

  const similar = (igdbId: number, slug: string) => ({
    name: `Game ${igdbId}`,
    slug,
    coverUrl: `https://cdn.squadzr.test/${igdbId}.webp`,
  })

  /** What a Catalog Import does after its upserts: rank the catalog and store it. */
  async function rankCatalog() {
    const repository = new DrizzleGameRepository(server.app.db, server.app.clock)
    await repository.runInTransaction(async (transaction) =>
      transaction.replaceSimilarGames(await rankSimilarGames(await transaction.findRankingGames()))
    )
  }

  async function read(slug: string) {
    const response = await get(server, `/api/games/slug/${slug}`)
    expect(response.statusCode, response.body).toBe(200)
    return gameBySlugResponseSchema.parse(response.json())
  }

  it('answers without details for a game no import has detailed', async () => {
    await insertGame(server, { slug: 'not-imported' })

    const response = await get(server, '/api/games/slug/not-imported')

    expect(response.statusCode, response.body).toBe(200)
    expect(Object.keys(response.json())).toEqual(['game'])
  })

  it('returns the details, with the similar games an anonymous visitor can open', async () => {
    const stored = {
      summary: 'First line.\nSecond line.',
      releaseDate: '2023-09-27',
      developers: ['Valve'],
      gameModes: [{ slug: 'multiplayer', name: 'Multiplayer' }],
      perspectives: [{ slug: 'first-person', name: 'First person' }],
      screenshots: [
        {
          url: 'https://cdn.squadzr.test/shot.jpg',
          thumbUrl: 'https://cdn.squadzr.test/shot-thumb.jpg',
        },
      ],
      trailerVideoId: 's6BNHro0vSg',
      links: { officialSite: 'https://www.counter-strike.net/cs2', steam: null },
    }
    await importGame(1, 'counter-strike-2', {
      details: createMockGameDetails({ ...stored, similarIgdbIds: [1, 2, 3, 4, 5, 6, 99] }),
    })
    await importGame(2, 'quiet')
    await importGame(3, 'delisted')
    await new DrizzleGameRepository(server.app.db, server.app.clock).delistByIgdbIds([3])
    // IGDB id 4 shares its slug with a more popular game, which owns it.
    await importGame(4, 'shared', { popularity: 10 })
    await importGame(40, 'shared', { popularity: 900 })
    await importGame(5, 'not-a-contract-slug$')
    const busy = await importGame(6, 'busy')
    await openSquad(busy.id, [], 'pc')
    await importGame(7, 'other-genre', { popularity: 10_000, genres: [SPORT] })
    await rankCatalog()

    const response = await read('counter-strike-2')

    expect(response.details).toEqual({
      ...stored,
      similarGames: [similar(6, 'busy'), similar(2, 'quiet'), similar(40, 'shared')],
    })
  })

  it('suggests games for a game the source lists nothing for, all of them linkable', async () => {
    const firstPerson = createMockGameDetails({
      perspectives: [{ slug: 'first-person', name: 'First person' }],
    })
    await importGame(1, 'counter-strike-2', { details: firstPerson })
    await importGame(2, 'same-view', { details: firstPerson })
    await importGame(3, 'delisted', { popularity: 10_000, details: firstPerson })
    await new DrizzleGameRepository(server.app.db, server.app.clock).delistByIgdbIds([3])
    await importGame(4, 'shared', { popularity: 10, details: firstPerson })
    await importGame(40, 'shared', { popularity: 900 })
    await importGame(5, 'other-genre', { genres: [SPORT], details: firstPerson })
    await rankCatalog()

    const response = await read('counter-strike-2')

    expect(response.details?.similarGames).toEqual([similar(2, 'same-view'), similar(40, 'shared')])
  })

  it('returns empty details for a game the source says nothing about', async () => {
    await importGame(1, 'bare')

    const { similarIgdbIds: _ids, ...empty } = createMockGameDetails()

    expect((await read('bare')).details).toEqual({ ...empty, similarGames: [] })
  })

  /** Game 1 and twelve others, ranked in the order of their numbers, 2 to 13. */
  async function importTwelveOthers() {
    await importGame(1, 'current')
    const others = new Map<number, { id: string }>()
    for (let n = 2; n <= 13; n += 1) {
      others.set(n, await importGame(n, `game-${n}`, { popularity: 9_000 - n * 100 }))
    }
    await rankCatalog()
    return (n: number) => others.get(n)!.id
  }

  const shown = async () => (await read('current')).details?.similarGames.map(({ slug }) => slug)

  const FIRST_FIVE = ['game-2', 'game-3', 'game-4', 'game-5', 'game-6']

  it('answers with no similar games while no ranking is stored, without an error', async () => {
    await importGame(1, 'current')
    await importGame(2, 'game-2')

    expect(await shown()).toEqual([])
  })

  it('moves a game with an Open Squad up only among the 10 stored', async () => {
    const idOf = await importTwelveOthers()
    // 11 is the 10th best and the last one stored; 12 is the 11th and is not.
    await openSquad(idOf(11), [], 'pc')
    await openSquad(idOf(12), [], 'pc')

    expect(await shown()).toEqual(['game-11', 'game-2', 'game-3', 'game-4', 'game-5'])
  })

  it('does not move a game up for a Ready or an expired Squad', async () => {
    const idOf = await importTwelveOthers()
    await readySquad(idOf(9), [], 'pc')
    await expiredSquad(idOf(10), [], 'pc')

    expect(await shown()).toEqual(FIRST_FIVE)
  })

  it('never shows a game delisted since it was ranked', async () => {
    const idOf = await importTwelveOthers()
    await openSquad(idOf(3), [], 'pc')
    await new DrizzleGameRepository(server.app.db, server.app.clock).delistByIgdbIds([3])

    expect(await shown()).toEqual(['game-2', 'game-4', 'game-5', 'game-6', 'game-7'])
  })

  it('keeps the details off every other game read', async () => {
    const game = await importGame(1, 'detailed', {
      details: createMockGameDetails({ summary: 'Only on the slug read.' }),
    })

    for (const url of ['/api/games', `/api/games/${game.id}`, '/api/games/popular']) {
      const response = await get(server, url)

      expect(response.statusCode, response.body).toBe(200)
      expect(response.body).toContain(game.id)
      expect(response.body).not.toContain('Only on the slug read.')
      expect(response.body).not.toContain('"details"')
    }
  })
})
