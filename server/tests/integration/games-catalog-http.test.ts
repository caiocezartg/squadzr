import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  gamesCatalogResponseSchema,
  gamesResponseSchema,
  popularGamesResponseSchema,
  type GamesCatalogResponse,
  type Platform,
} from '@squadzr/schemas'
import { gameDetails } from '@infrastructure/database/schema'
import { signIn } from '@test/harness/auth'
import { FakeClock } from '@test/harness/clock'
import { createRoom, get, insertGame, setRoomLifecycle } from '@test/harness/rooms'
import { buildTestServer, type TestServer } from '@test/harness/test-server'

const NOW = new Date('2031-06-01T12:00:00Z')
const DAY_MS = 24 * 60 * 60_000

const SHOOTER = { slug: 'shooter', name: 'Shooter' }
const PUZZLE = { slug: 'puzzle', name: 'Puzzle' }

let server: TestServer

beforeEach(async () => {
  server = await buildTestServer({}, { clock: new FakeClock(NOW) })
})

afterEach(async () => {
  await server.close()
})

async function readCatalog(query: Record<string, string> = {}): Promise<GamesCatalogResponse> {
  const response = await get(server, `/api/games/catalog?${new URLSearchParams(query).toString()}`)
  expect(response.statusCode, response.body).toBe(200)
  return gamesCatalogResponseSchema.parse(response.json())
}

async function names(query: Record<string, string> = {}): Promise<string[]> {
  return (await readCatalog(query)).games.map((entry) => entry.game.name)
}

/** Creates an Open Squad on a fresh host, so the per-host create limit never applies. */
async function openSquad(gameId: string, platform?: Platform) {
  const host = await signIn(server, 'Host')
  return createRoom(server, host, { gameId, ...(platform && { platform }) })
}

async function expiredSquad(gameId: string) {
  const room = await openSquad(gameId)
  await setRoomLifecycle(server, room.id, {
    createdAt: new Date(NOW.getTime() - 2 * DAY_MS),
    lastActivityAt: new Date(NOW.getTime() - DAY_MS - 1),
    readyAt: null,
  })
}

async function readySquad(gameId: string) {
  const room = await openSquad(gameId)
  await setRoomLifecycle(server, room.id, {
    createdAt: new Date(NOW.getTime() - 60_000),
    lastActivityAt: new Date(NOW.getTime() - 30_000),
    readyAt: new Date(NOW.getTime() - 10_000),
  })
}

describe('GET /api/games/catalog', () => {
  it('returns the 24 most popular Listed Games by default, whatever their featured rank', async () => {
    for (let index = 0; index < 26; index += 1) {
      await insertGame(server, { name: `Game ${String(index)}`, popularity: 1_000 - index })
    }
    await insertGame(server, { name: 'Featured', popularity: 1, featuredRank: 1 })
    await insertGame(server, { name: 'Delisted', popularity: 9_000, listed: false })

    const page = await readCatalog()

    expect(page.games.map((entry) => entry.game.name)).toEqual(
      Array.from({ length: 24 }, (_, index) => `Game ${String(index)}`)
    )
    expect(page).toMatchObject({ totalGames: 27, total: 27 })
  })

  it('answers an empty catalog with zero totals', async () => {
    expect(await readCatalog()).toEqual({ totalGames: 0, total: 0, games: [] })
  })

  it('answers an offset past the end with no games and the right totals', async () => {
    await insertGame(server, { name: 'Arena', genres: [SHOOTER] })
    await insertGame(server, { name: 'Blocks', genres: [PUZZLE] })

    expect(await readCatalog({ genre: 'shooter', offset: '50' })).toEqual({
      totalGames: 2,
      total: 1,
      games: [],
    })
  })

  it.each<Record<string, string>>([
    { limit: '49' },
    { limit: '0' },
    { offset: '-1' },
    { platform: 'dreamcast' },
    { squadSize: '4' },
    { openSquads: 'false' },
    { sort: 'newest' },
    { genre: 'Not a slug' },
    { search: 'a'.repeat(101) },
  ])('refuses %o', async (query) => {
    const response = await get(
      server,
      `/api/games/catalog?${new URLSearchParams(query).toString()}`
    )
    expect(response.statusCode).toBe(400)
  })
})

describe('the filters', () => {
  it('keeps the games of one genre, and none for a genre no game has', async () => {
    await insertGame(server, { name: 'Arena', genres: [SHOOTER, PUZZLE] })
    await insertGame(server, { name: 'Blocks', genres: [PUZZLE] })
    await insertGame(server, { name: 'Bare' })

    expect(await names({ genre: 'shooter' })).toEqual(['Arena'])
    expect(await names({ genre: 'puzzle' })).toEqual(['Arena', 'Blocks'])
    expect(await readCatalog({ genre: 'shoot' })).toEqual({ totalGames: 3, total: 0, games: [] })
  })

  it('keeps the games of one platform', async () => {
    await insertGame(server, { name: 'Both', platforms: ['pc', 'ps5'] })
    await insertGame(server, { name: 'Computer', platforms: ['pc'] })
    await insertGame(server, { name: 'Unknown', platforms: [] })

    expect(await names({ platform: 'pc' })).toEqual(['Both', 'Computer'])
    expect(await names({ platform: 'ps5' })).toEqual(['Both'])
  })

  it.each([
    ['2', ['Size 2']],
    ['3-4', ['Size 3', 'Size 4']],
    ['5', ['Size 5']],
    ['6+', ['Size 6', 'Size 40']],
  ])('keeps the games whose Squad holds %s', async (squadSize, expected) => {
    for (const maxPlayers of [2, 3, 4, 5, 6, 40]) {
      await insertGame(server, {
        name: `Size ${String(maxPlayers)}`,
        maxPlayers,
        popularity: 100 - maxPlayers,
      })
    }

    expect(await names({ squadSize })).toEqual(expected)
  })

  it('keeps the games with an Open Squad, not an expired or a Ready one', async () => {
    const open = await insertGame(server, { name: 'Open' })
    const expired = await insertGame(server, { name: 'Expired' })
    const ready = await insertGame(server, { name: 'Ready' })
    await insertGame(server, { name: 'Quiet' })
    await openSquad(open.id)
    await expiredSquad(expired.id)
    await readySquad(ready.id)

    const page = await readCatalog({ openSquads: 'true' })

    expect(page).toMatchObject({
      totalGames: 4,
      total: 1,
      games: [{ game: { name: 'Open' }, openSquadCount: 1 }],
    })
  })

  it('adds up every filter and the search', async () => {
    const wanted = {
      genres: [SHOOTER],
      platforms: ['pc' as const],
      maxPlayers: 5,
    }
    const match = await insertGame(server, { ...wanted, name: 'Arena Prime' })
    const others = [
      await insertGame(server, { ...wanted, name: 'Arena Genre', genres: [PUZZLE] }),
      await insertGame(server, { ...wanted, name: 'Arena Platform', platforms: ['ps5'] }),
      await insertGame(server, { ...wanted, name: 'Arena Size', maxPlayers: 4 }),
      await insertGame(server, { ...wanted, name: 'Something Else' }),
    ]
    await insertGame(server, { ...wanted, name: 'Arena Quiet' })
    for (const game of [match, ...others]) await openSquad(game.id, game.platforms[0])

    const page = await readCatalog({
      search: 'arena',
      genre: 'shooter',
      platform: 'pc',
      squadSize: '5',
      openSquads: 'true',
    })

    expect(page).toMatchObject({ totalGames: 6, total: 1, games: [{ game: { id: match.id } }] })
  })
})

describe('the order', () => {
  it('ranks by Open Squads, then popularity, then name', async () => {
    const busy = await insertGame(server, { name: 'Busy', popularity: 1 })
    const single = await insertGame(server, { name: 'Single', popularity: 2 })
    await insertGame(server, { name: 'Tie B', popularity: 50 })
    await insertGame(server, { name: 'Tie A', popularity: 50 })
    await openSquad(busy.id)
    await openSquad(busy.id)
    await openSquad(single.id)

    const { games } = await readCatalog({ sort: 'open-squads' })

    expect(games.map((entry) => [entry.game.name, entry.openSquadCount])).toEqual([
      ['Busy', 2],
      ['Single', 1],
      ['Tie A', 0],
      ['Tie B', 0],
    ])
  })

  it('sorts names ignoring case and accents', async () => {
    for (const name of ['zeta', 'Écho', 'delta', 'Foxtrot', 'Echo 2']) {
      await insertGame(server, { name })
    }

    expect(await names({ sort: 'name' })).toEqual(['delta', 'Écho', 'Echo 2', 'Foxtrot', 'zeta'])
  })

  it('applies the asked order to a search too', async () => {
    await insertGame(server, { name: 'Arena', popularity: 1 })
    await insertGame(server, { name: 'Super Arena', popularity: 100 })

    expect(await names({ search: 'arena' })).toEqual(['Arena', 'Super Arena'])
    expect(await names({ search: 'arena', sort: 'popular' })).toEqual(['Super Arena', 'Arena'])
  })

  it.each<Record<string, string>>([
    {},
    { sort: 'popular' },
    { sort: 'open-squads' },
    { sort: 'name' },
    { search: 'twin' },
  ])('returns each tied game once across the pages with %o', async (query) => {
    const ids: string[] = []
    for (let index = 0; index < 7; index += 1) {
      ids.push((await insertGame(server, { name: 'Twin', genres: [SHOOTER] })).id)
    }
    await insertGame(server, { name: 'Twin', genres: [PUZZLE] })

    const walked: string[] = []
    for (let offset = 0; offset < 8; offset += 2) {
      const page = await readCatalog({
        ...query,
        genre: 'shooter',
        limit: '2',
        offset: String(offset),
      })
      expect(page.total).toBe(7)
      walked.push(...page.games.map((entry) => entry.game.id))
    }

    expect(walked).toEqual([...ids].sort())
  })
})

describe('the search', () => {
  /** The catalog's matches, after checking they are those of `GET /api/games`, in its order. */
  async function matches(search: string): Promise<string[]> {
    const response = await get(server, `/api/games?${new URLSearchParams({ search }).toString()}`)
    const suggested = gamesResponseSchema.parse(response.json()).games
    const page = await readCatalog({ search })

    expect(page.games.map((entry) => entry.game)).toEqual(suggested)
    expect(page.total).toBe(suggested.length)
    return suggested.map((game) => game.name)
  }

  beforeEach(async () => {
    await insertGame(server, { name: 'Counter-Strike 2', aliases: ['cs2'], popularity: 9_000 })
    await insertGame(server, { name: 'Fortnite', popularity: 9_500 })
    await insertGame(server, { name: 'Infinite Forest Idle' })
    await insertGame(server, { name: 'Elite Force' })
    await insertGame(server, { name: 'Fortnite Hidden', popularity: 9_900, listed: false })
  })

  it('finds a game by its alias', async () => {
    expect(await matches('cs2')).toEqual(['Counter-Strike 2'])
  })

  it('finds a game by a misspelled name and counts the similar ones', async () => {
    expect(await matches('fornite')).toEqual(['Fortnite', 'Infinite Forest Idle', 'Elite Force'])
  })

  it('closes the list to the similar ones on an exact name, in every order', async () => {
    expect(await matches('fortnite')).toEqual(['Fortnite'])
    expect(await readCatalog({ search: 'fortnite', sort: 'name' })).toMatchObject({ total: 1 })
  })

  it('ignores a text of only punctuation', async () => {
    expect(await readCatalog({ search: '!!!' })).toEqual(await readCatalog())
  })
})

describe('each entry', () => {
  it('counts Open Squads and names the slug owner as the popular list does', async () => {
    const slug = 'arena'
    const busy = await insertGame(server, { slug, name: 'Busy', popularity: 1 })
    await insertGame(server, { slug, name: 'Owner', popularity: 50 })
    await insertGame(server, { slug, name: 'Hidden', popularity: 100, listed: false })
    await openSquad(busy.id)
    await openSquad(busy.id)
    await expiredSquad(busy.id)
    await readySquad(busy.id)

    const popular = popularGamesResponseSchema.parse(
      (await get(server, '/api/games/popular')).json()
    )
    const { games } = await readCatalog({ sort: 'open-squads' })

    expect(games).toEqual(popular.games.map(({ topTags: _topTags, ...entry }) => entry))
    expect(games).toMatchObject([
      { game: { name: 'Busy' }, openSquadCount: 2, isCanonicalForSlug: false },
      { game: { name: 'Owner' }, openSquadCount: 0, isCanonicalForSlug: true },
    ])
  })

  it('carries the release year when the catalog has a date', async () => {
    const dated = await insertGame(server, { name: 'Dated', popularity: 2 })
    await insertGame(server, { name: 'Undated', popularity: 1 })
    await server.app.db.insert(gameDetails).values({
      gameId: dated.id,
      releaseDate: '2012-08-21',
      developers: [],
      gameModes: [],
      perspectives: [],
      screenshots: [],
      similarIgdbIds: [],
    })

    const { games } = await readCatalog()

    expect(games.map((entry) => entry.game.releaseYear)).toEqual([2012, undefined])
  })
})
