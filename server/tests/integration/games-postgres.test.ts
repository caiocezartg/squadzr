import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Platform } from '@squadzr/schemas'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { eq, sql } from 'drizzle-orm'
import * as schema from '@infrastructure/database/schema'
import { gameDetails, games } from '@infrastructure/database/schema'
import { DrizzleGameRepository } from '@infrastructure/repositories/drizzle-game.repository'
import { FakeClock } from '@test/harness/clock'
import { signIn } from '@test/harness/auth'
import { createRoom, insertGameFixture, setRoomLifecycle } from '@test/harness/rooms'
import { buildTestServer, type TestServer } from '@test/harness/test-server'
import { createMockGameDetails } from '@test/mocks'

// CCC-89: the Catalog Import identifies a game by its IGDB id. upsertByIgdbId
// resolves its conflict inside PostgreSQL on that id, refreshes the catalog
// fields (slug included) and leaves every other row alone.

const LOL = {
  igdbId: 115,
  name: 'League of Legends',
  slug: 'lol',
  genres: [{ slug: 'moba', name: 'MOBA' }],
  platforms: ['pc'] as Platform[],
  aliases: [] as string[],
  coverUrl: 'https://cdn.squadzr.test/lol.webp',
  thumbnailUrl: 'https://cdn.squadzr.test/lol-thumb.webp',
  popularity: 950,
  minPlayers: 2,
  maxPlayers: 5,
  featuredRank: 2,
  details: createMockGameDetails(),
}

const DETAILS = createMockGameDetails({
  summary: 'First line.\n\nSecond line.',
  releaseDate: '2009-10-27',
  developers: ['Riot Games', 'Virtuos'],
  gameModes: [{ slug: 'multiplayer', name: 'Multiplayer' }],
  perspectives: [{ slug: 'bird-view-slash-isometric', name: 'Bird view / Isometric' }],
  screenshots: [
    {
      url: 'https://cdn.squadzr.test/shot.jpg',
      thumbUrl: 'https://cdn.squadzr.test/shot-thumb.jpg',
    },
  ],
  trailerVideoId: 'BGtROJeMPeE',
  links: {
    officialSite: 'https://www.leagueoflegends.com/',
    steam: 'https://store.steampowered.com/app/1',
  },
  similarIgdbIds: [7313, 5570, 9898],
})

let server: TestServer
let repository: DrizzleGameRepository

beforeEach(async () => {
  server = await buildTestServer()
  repository = new DrizzleGameRepository(server.app.db, server.app.clock)
})

afterEach(async () => {
  await server.close()
})

async function countRows(): Promise<number> {
  return (await server.app.db.select().from(games)).length
}

describe('DrizzleGameRepository.upsertByIgdbId', () => {
  it('inserts a game whose IGDB id is new, next to the games already stored', async () => {
    await repository.upsertByIgdbId(LOL)
    const cs2 = await repository.upsertByIgdbId({
      ...LOL,
      igdbId: 2052,
      name: 'Counter-Strike 2',
      slug: 'cs2',
    })

    expect(cs2).toMatchObject({ igdbId: 2052, name: 'Counter-Strike 2', slug: 'cs2' })
    expect(await countRows()).toBe(2)
  })

  it('updates the row on an IGDB-id conflict, keeping its id and creation time', async () => {
    const created = await repository.upsertByIgdbId(LOL)
    const before = new Date()

    const updated = await repository.upsertByIgdbId({
      ...LOL,
      name: 'League of Legends: Wild Rift',
      slug: 'league-of-legends-wild-rift',
      coverUrl: 'https://cdn.squadzr.test/wild-rift.webp',
      popularity: 980,
      minPlayers: 1,
      maxPlayers: 6,
      featuredRank: null,
    })

    expect(updated).toMatchObject({
      id: created.id,
      igdbId: 115,
      slug: 'league-of-legends-wild-rift',
      name: 'League of Legends: Wild Rift',
      coverUrl: 'https://cdn.squadzr.test/wild-rift.webp',
      popularity: 980,
      minPlayers: 1,
      maxPlayers: 6,
      featuredRank: null,
    })
    expect(updated.createdAt).toEqual(created.createdAt)
    expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(before.getTime())
    expect(await countRows()).toBe(1)
  })

  it('stamps updatedAt from the injected clock on an IGDB-id conflict', async () => {
    const instant = new Date('2026-01-01T00:00:00.000Z')
    await repository.upsertByIgdbId(LOL)
    const pinned = new DrizzleGameRepository(server.app.db, new FakeClock(instant))

    const updated = await pinned.upsertByIgdbId({ ...LOL, name: 'League of Legends: Wild Rift' })

    expect(updated.updatedAt).toEqual(instant)
  })

  it('stores the platforms and replaces them on an IGDB-id conflict', async () => {
    const created = await repository.upsertByIgdbId({ ...LOL, platforms: ['pc', 'ps5'] })
    expect(created.platforms).toEqual(['pc', 'ps5'])

    const updated = await repository.upsertByIgdbId({ ...LOL, platforms: [] })

    expect(updated.id).toBe(created.id)
    expect(updated.platforms).toEqual([])
    expect((await repository.findById(created.id))?.platforms).toEqual([])
  })

  it('stores the aliases and the search text normalized, without repeats or the game name', async () => {
    const created = await repository.upsertByIgdbId({
      ...LOL,
      name: 'Pokémon UNITE',
      aliases: ['PKMN Unite', 'pkmn  unite', 'Pokemon Unite', '  ', '!!', 'Unite'],
    })

    const [row] = await server.app.db.select().from(games).where(eq(games.id, created.id))
    expect(row?.aliases).toEqual(['pkmn unite', 'unite'])
    expect(row?.searchText).toBe('pokemon unite | pkmn unite | unite')
  })

  it('stores the search text alone when the game has no aliases', async () => {
    const created = await repository.upsertByIgdbId({ ...LOL, name: 'Counter-Strike 2' })

    const [row] = await server.app.db.select().from(games).where(eq(games.id, created.id))
    expect(row?.aliases).toEqual([])
    expect(row?.searchText).toBe('counter strike 2')
  })

  it('rewrites the aliases and the search text on an IGDB-id conflict', async () => {
    const created = await repository.upsertByIgdbId({ ...LOL, aliases: ['lol'] })

    await repository.upsertByIgdbId({
      ...LOL,
      name: 'League of Legends: Wild Rift',
      aliases: ['wr'],
    })

    const [row] = await server.app.db.select().from(games).where(eq(games.id, created.id))
    expect(row?.aliases).toEqual(['wr'])
    expect(row?.searchText).toBe('league of legends wild rift | wr')
  })

  it('keeps exactly one row when the same catalog entry is upserted again', async () => {
    const first = await repository.upsertByIgdbId(LOL)
    const second = await repository.upsertByIgdbId(LOL)

    expect(second.id).toBe(first.id)
    expect(await countRows()).toBe(1)
  })

  it('allows the same slug on different IGDB ids: identity moved off the slug', async () => {
    const first = await repository.upsertByIgdbId(LOL)
    const second = await repository.upsertByIgdbId({ ...LOL, igdbId: 1150 })

    expect(second.id).not.toBe(first.id)
    expect(second.slug).toBe(first.slug)
    expect(await countRows()).toBe(2)
  })
})

describe('DrizzleGameRepository listing actions', () => {
  it('delists and relists only the imported rows addressed by IGDB id', async () => {
    const imported = await repository.upsertByIgdbId(LOL)
    await server.app.db.insert(games).values({
      name: 'Legacy game',
      slug: 'legacy-game',
      searchText: 'legacy game',
      coverUrl: 'https://cdn.squadzr.test/legacy.webp',
      thumbnailUrl: 'https://cdn.squadzr.test/legacy.webp',
      listed: true,
    })

    expect(await repository.delistByIgdbIds([imported.igdbId!])).toBe(1)
    const delisted = await repository.findById(imported.id)
    expect(delisted?.listed).toBe(false)

    // A legacy row has no IGDB id, so no IGDB-id list can reach it.
    expect(await repository.delistByIgdbIds([999_999])).toBe(0)

    expect(await repository.relistByIgdbIds([imported.igdbId!])).toBe(1)
    const relisted = await repository.findById(imported.id)
    expect(relisted?.listed).toBe(true)

    const legacy = (await repository.findAll()).find((game) => game.igdbId === null)
    expect(legacy?.listed).toBe(true)
  })
})

// #100: the similarity search reads its threshold from a setting; it must stay inside the search's
// transaction, because the connection goes back to the pool for the next request.
describe('DrizzleGameRepository.search', () => {
  let pool: pg.Pool

  beforeEach(() => {
    // One connection, so the search and the reads below share the same session.
    pool = new pg.Pool({ connectionString: server.databaseUrl, max: 1 })
  })

  afterEach(async () => {
    // Runs before the outer teardown drops the database, which fails while a connection is open.
    await pool.end()
  })

  it('leaves the pg_trgm threshold of the pooled connection untouched', async () => {
    const db = drizzle(pool, { schema })
    const single = new DrizzleGameRepository(db, server.app.clock)
    await single.upsertByIgdbId({ ...LOL, name: 'Valorant', igdbId: 126_459 })
    // A value the search never uses (0.5 or 0.7), so a leak would change it.
    await db.execute(sql`SELECT set_config('pg_trgm.word_similarity_threshold', '0.9', false)`)
    const readThreshold = async () =>
      (
        await db.execute<{ value: string | null }>(
          sql`SELECT current_setting('pg_trgm.word_similarity_threshold', true) AS value`
        )
      ).rows[0]?.value

    expect(await readThreshold()).toBe('0.9')
    expect((await single.search({ search: 'valorat', limit: 5 })).map((g) => g.name)).toEqual([
      'Valorant',
    ])

    expect(await readThreshold()).toBe('0.9')
  })
})

describe('DrizzleGameRepository.findBySlug', () => {
  const NOW = new Date('2031-06-01T12:00:00.000Z')
  const DAY_MS = 24 * 60 * 60_000

  it('finds games by slug with their Open Squad count and top three tags', async () => {
    const pinned = await buildTestServer({}, { clock: new FakeClock(NOW) })
    try {
      const repo = new DrizzleGameRepository(pinned.app.db, pinned.app.clock)
      const game = await repo.upsertByIgdbId({ ...LOL, slug: 'league-of-legends' })

      const openSquad = async (tags: string[]) => {
        const host = await signIn(pinned, 'Host')
        return createRoom(pinned, host, { gameId: game.id, tags, platform: 'pc' })
      }

      await openSquad(['ranked', 'chill'])
      await openSquad(['ranked', 'casual'])
      await openSquad(['chill', 'casual'])
      await openSquad(['ranked', 'ranked', 'duo'])

      const expired = await openSquad(['zzz'])
      await setRoomLifecycle(pinned, expired.id, {
        createdAt: new Date(NOW.getTime() - 2 * DAY_MS),
        lastActivityAt: new Date(NOW.getTime() - DAY_MS - 1),
        readyAt: null,
      })

      const ready = await openSquad(['aaa'])
      await setRoomLifecycle(pinned, ready.id, {
        createdAt: new Date(NOW.getTime() - 60_000),
        lastActivityAt: new Date(NOW.getTime() - 30_000),
        readyAt: new Date(NOW.getTime() - 10_000),
      })

      const results = await repo.findBySlug({ slug: 'league-of-legends', now: NOW })

      expect(results).toHaveLength(1)
      expect(results[0]).toEqual({
        game,
        openSquadCount: 4,
        topTags: ['ranked', 'casual', 'chill'],
      })
    } finally {
      await pinned.close()
    }
  })

  it('returns the Listed games sharing a slug ordered by popularity descending then id ascending', async () => {
    const low = await repository.upsertByIgdbId({
      ...LOL,
      igdbId: 101,
      name: 'Low',
      slug: 'shared-slug',
      popularity: 10,
    })
    const high = await repository.upsertByIgdbId({
      ...LOL,
      igdbId: 102,
      name: 'High',
      slug: 'shared-slug',
      popularity: 500,
    })
    const tiedA = await repository.upsertByIgdbId({
      ...LOL,
      igdbId: 103,
      name: 'Tied A',
      slug: 'shared-slug',
      popularity: 200,
    })
    const tiedB = await repository.upsertByIgdbId({
      ...LOL,
      igdbId: 104,
      name: 'Tied B',
      slug: 'shared-slug',
      popularity: 200,
    })
    await repository.delistByIgdbIds([low.igdbId!])

    const results = await repository.findBySlug({ slug: 'shared-slug', now: NOW })

    const tiedIds = [tiedA.id, tiedB.id].sort()
    expect(results.map((entry) => entry.game.id)).toEqual([high.id, ...tiedIds])
    expect(results.every((entry) => entry.game.listed)).toBe(true)
  })

  it('returns an empty list when no game matches the slug', async () => {
    expect(await repository.findBySlug({ slug: 'unknown-slug', now: NOW })).toEqual([])
  })

  it('indexes games.slug so lookups do not require a sequential scan', async () => {
    const indexes = await server.app.db.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE tablename = 'games' AND indexname = 'games_slug_idx'`
    )

    expect(indexes.rows).toHaveLength(1)
  })
})

describe('DrizzleGameRepository game details (#230)', () => {
  const detailRows = () => server.app.db.select().from(gameDetails)

  it('stores the details with an inserted game and reads them back as written', async () => {
    const game = await repository.upsertByIgdbId({ ...LOL, details: DETAILS })

    expect(await repository.findDetails(game.id)).toEqual(DETAILS)
  })

  it('replaces the details on the next upsert, keeping one row per game', async () => {
    const game = await repository.upsertByIgdbId({ ...LOL, details: DETAILS })
    const replaced = createMockGameDetails({
      summary: 'Rewritten.',
      developers: ['Riot Games'],
      links: { officialSite: null, steam: 'https://store.steampowered.com/app/2' },
      similarIgdbIds: [9898, 7313],
    })

    await repository.upsertByIgdbId({ ...LOL, details: replaced })

    expect(await repository.findDetails(game.id)).toEqual(replaced)
    expect(await detailRows()).toHaveLength(1)
  })

  it('removes a detail the source no longer has', async () => {
    const game = await repository.upsertByIgdbId({ ...LOL, details: DETAILS })

    await repository.upsertByIgdbId(LOL)

    expect(await repository.findDetails(game.id)).toEqual(createMockGameDetails())
  })

  it('writes the game and its details together or not at all', async () => {
    const overflow = createMockGameDetails({ trailerVideoId: 'longer-than-a-video-id' })

    await expect(repository.upsertByIgdbId({ ...LOL, details: overflow })).rejects.toThrow()

    expect(await countRows()).toBe(0)
    expect(await detailRows()).toHaveLength(0)
  })

  it('answers null for a game no import has detailed', async () => {
    const { game } = await insertGameFixture(server)

    expect(await repository.findDetails(game.id)).toBeNull()
  })

  it('deletes the details with their game', async () => {
    const game = await repository.upsertByIgdbId({ ...LOL, details: DETAILS })

    await server.app.db.delete(games).where(eq(games.id, game.id))

    expect(await detailRows()).toHaveLength(0)
  })
})

describe('DrizzleGameRepository.findListedByIgdbIds (#230)', () => {
  const NOW = new Date('2031-06-01T12:00:00Z')

  it('returns the Listed Games with their Open Squads and slug ownership', async () => {
    const owner = await repository.upsertByIgdbId({
      ...LOL,
      igdbId: 201,
      name: 'Owner',
      slug: 'shared',
      popularity: 900,
    })
    const shadowed = await repository.upsertByIgdbId({
      ...LOL,
      igdbId: 202,
      name: 'Shadowed',
      slug: 'shared',
      popularity: 100,
    })
    await repository.upsertByIgdbId({ ...LOL, igdbId: 203, name: 'Gone', slug: 'gone' })
    await repository.delistByIgdbIds([203])
    const host = await signIn(server, 'Host')
    const room = await createRoom(server, host, {
      gameId: shadowed.id,
      tags: ['ranked'],
      platform: 'pc',
    })
    await setRoomLifecycle(server, room.id, {
      createdAt: new Date(NOW.getTime() - 60_000),
      lastActivityAt: new Date(NOW.getTime() - 60_000),
      readyAt: null,
    })

    const found = await repository.findListedByIgdbIds({ igdbIds: [201, 202, 203, 999], now: NOW })

    expect(
      found
        .map((entry) => ({
          id: entry.game.id,
          openSquadCount: entry.openSquadCount,
          isCanonicalForSlug: entry.isCanonicalForSlug,
        }))
        .sort((left, right) => left.openSquadCount - right.openSquadCount)
    ).toEqual([
      { id: owner.id, openSquadCount: 0, isCanonicalForSlug: true },
      { id: shadowed.id, openSquadCount: 1, isCanonicalForSlug: false },
    ])
  })

  it('returns nothing for no ids', async () => {
    await repository.upsertByIgdbId(LOL)

    expect(await repository.findListedByIgdbIds({ igdbIds: [], now: NOW })).toEqual([])
  })
})
