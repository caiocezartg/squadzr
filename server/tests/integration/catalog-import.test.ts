import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import type { IGameRepository } from '@domain/repositories/game.repository'
import { gameDetails, games } from '@infrastructure/database/schema'
import { IgdbGameCatalogSource } from '@infrastructure/igdb/igdb-game-catalog-source'
import { DrizzleGameRepository } from '@infrastructure/repositories/drizzle-game.repository'
import {
  CatalogImportSafetyError,
  CatalogImportUseCase,
  type CatalogImportSafety,
  type CuratedGame,
  type GameAliases,
} from '@application/use-cases/game/catalog-import.use-case'
import { GAME_CATALOG_IMPORT } from '@config/constants'
import { createCatalogImportUseCase } from '@interface/factories/catalog-import.factory'
import { CURATED_GAMES } from '@interface/catalog/curated-games'
import { failAfterStoringSimilarGames, failAtRelist } from '@test/harness/failing-game-repository'
import { createCandidate, FakeGameCatalogSource } from '@test/harness/game-catalog-source'
import { buildTestServer, type TestServer } from '@test/harness/test-server'
import { createMockGameDetails } from '@test/mocks'

// CCC-89: one Catalog Import run brings the Game Catalog in line with the
// candidates of a Game Catalog Source, in one transaction, with the safety
// stops and the curated squad sizes/featured ranks applied exactly in order.

const SAFETY: CatalogImportSafety = {
  minimumRetainedFraction: GAME_CATALOG_IMPORT.MINIMUM_RETAINED_FRACTION,
  minimumCandidates: GAME_CATALOG_IMPORT.MINIMUM_CANDIDATES,
}
/** Lets the rule-focused tests run with small fixtures; the safety suite pins the real limits. */
const SMALL_CATALOG_SAFETY: CatalogImportSafety = {
  minimumRetainedFraction: 0.1,
  minimumCandidates: 1,
}

let server: TestServer
let source: FakeGameCatalogSource

beforeEach(async () => {
  server = await buildTestServer()
  source = new FakeGameCatalogSource()
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await server.close()
})

function buildUseCase(
  options: {
    curated?: readonly CuratedGame[]
    safety?: CatalogImportSafety
    aliases?: GameAliases
  } = {}
): CatalogImportUseCase {
  return new CatalogImportUseCase(
    source,
    new DrizzleGameRepository(server.app.db, server.app.clock),
    options.curated ?? [],
    options.safety ?? SMALL_CATALOG_SAFETY,
    options.aliases ?? new Map()
  )
}

async function catalog() {
  return server.app.db.select().from(games)
}

async function detailsByIgdbId() {
  const rows = await server.app.db
    .select({ igdbId: games.igdbId, details: gameDetails })
    .from(gameDetails)
    .innerJoin(games, eq(games.id, gameDetails.gameId))
    .orderBy(games.igdbId)
  return new Map(rows.map((row) => [row.igdbId, row.details]))
}

/** The stored similar games of each detailed game, both as IGDB ids. */
async function rankedByIgdbId(): Promise<Map<number | null, (number | null | undefined)[]>> {
  const igdbIds = new Map((await catalog()).map((row) => [row.id, row.igdbId]))

  return new Map(
    [...(await detailsByIgdbId())].map(([igdbId, details]) => [
      igdbId,
      details.similarGameIds.map((id) => igdbIds.get(id)),
    ])
  )
}

/** Candidates the earlier the more popular, so equal overlaps rank by IGDB id. */
function byPopularity(count: number, start = 2000) {
  return candidates(count, start).map((candidate) => ({
    ...candidate,
    // Halving keeps the scores apart on the logarithmic scale.
    popularitySignals: {
      playing: 2 ** (2000 - candidate.igdbId),
      steamRank: null,
      twitchRank: null,
    },
  }))
}

async function seedListedGames(count: number): Promise<void> {
  const values = Array.from({ length: count }, (_, index) => {
    const igdbId = 5000 + index
    return {
      igdbId,
      name: `Seeded ${igdbId}`,
      slug: `seeded-${igdbId}`,
      searchText: `seeded ${igdbId}`,
      coverUrl: `https://cdn.squadzr.test/seeded-${igdbId}.webp`,
      thumbnailUrl: `https://cdn.squadzr.test/seeded-${igdbId}.webp`,
      listed: true,
    }
  })
  await server.app.db.insert(games).values(values)
}

function candidates(count: number, start = 2000) {
  return Array.from({ length: count }, (_, index) => {
    const igdbId = start + index
    return createCandidate({
      igdbId,
      name: `Game ${igdbId}`,
      slug: `game-${igdbId}`,
    })
  })
}

interface LockGate {
  readonly onLocked: () => void
  readonly release: Promise<void>
}

/** Holds the transaction open right after it acquired the Catalog Import lock. */
function createGatedRepository(inner: IGameRepository, gate: LockGate): IGameRepository {
  return {
    findById: (id) => inner.findById(id),
    findCatalogEntries: () => inner.findCatalogEntries(),
    search: (input) => inner.search(input),
    findPopular: (input) => inner.findPopular(input),
    findBySlug: (input) => inner.findBySlug(input),
    findDetails: (gameId) => inner.findDetails(gameId),
    findListedSimilarGames: (input) => inner.findListedSimilarGames(input),
    findRankingGames: () => inner.findRankingGames(),
    replaceSimilarGames: (rankings) => inner.replaceSimilarGames(rankings),
    countListed: () => inner.countListed(),
    upsertByIgdbId: (input) => inner.upsertByIgdbId(input),
    delistByIgdbIds: (igdbIds) => inner.delistByIgdbIds(igdbIds),
    relistByIgdbIds: (igdbIds) => inner.relistByIgdbIds(igdbIds),
    acquireCatalogImportLock: async () => {
      await inner.acquireCatalogImportLock()
      gate.onLocked()
      await gate.release
    },
    runInTransaction: (work) =>
      inner.runInTransaction((tx) => work(createGatedRepository(tx, gate))),
  }
}

/** Waits until a connection of this test's database blocks on the import lock. */
async function waitForAdvisoryLockWaiter(): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const { rows } = await server.app.db.execute<{ waiters: number }>(sql`
      select count(*)::int as waiters
      from pg_locks l
      join pg_stat_activity a on a.pid = l.pid
      where l.locktype = 'advisory'
        and not l.granted
        and a.datname = current_database()
    `)
    if ((rows[0]?.waiters ?? 0) > 0) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }

  throw new Error('no Catalog Import run waited on the advisory lock')
}

describe('CatalogImportUseCase', () => {
  it('creates every candidate with the curated squad sizes and featured ranks', async () => {
    const curated: CuratedGame[] = [
      { igdbId: 1001, name: 'League of Legends', minPlayers: 4, maxPlayers: 50, featuredRank: 1 },
      { igdbId: 1002, name: 'Counter-Strike 2', minPlayers: 2, maxPlayers: 3, featuredRank: null },
    ]
    source.withCandidates([
      createCandidate({
        igdbId: 1001,
        name: 'League of Legends',
        slug: 'lol',
        multiplayer: { onlineCoopMax: null, onlineMax: 5 },
      }),
      createCandidate({ igdbId: 1002, name: 'Counter-Strike 2', slug: 'cs2' }),
      createCandidate({
        igdbId: 1003,
        name: 'Deep Rock Galactic',
        slug: 'deep-rock-galactic',
        genres: [{ slug: 'shooter', name: 'Shooter' }],
        coverUrl: 'https://images.igdb.com/cover/drg.webp',
        thumbnailUrl: 'https://images.igdb.com/thumb/drg.webp',
        multiplayer: { onlineCoopMax: 8, onlineMax: null },
        popularitySignals: { playing: 250, steamRank: null, twitchRank: null },
      }),
    ])

    const summary = await buildUseCase({ curated }).execute()

    expect(summary).toMatchObject({
      created: 3,
      updated: 0,
      delisted: 0,
      relisted: 0,
      received: 3,
      dropped: 0,
    })
    expect(summary.durationMs).toBeGreaterThanOrEqual(0)

    const rows = await catalog()
    expect(rows).toHaveLength(3)
    expect(rows.find((row) => row.igdbId === 1001)).toMatchObject({
      name: 'League of Legends',
      slug: 'lol',
      minPlayers: 4,
      maxPlayers: 40,
      featuredRank: 1,
      // ln(1 + 100 / 100) / ln(1 + 250 / 100)
      popularity: 5533,
      listed: true,
    })
    expect(rows.find((row) => row.igdbId === 1002)).toMatchObject({
      minPlayers: 2,
      maxPlayers: 3,
      featuredRank: null,
    })
    expect(rows.find((row) => row.igdbId === 1003)).toMatchObject({
      name: 'Deep Rock Galactic',
      genres: [{ slug: 'shooter', name: 'Shooter' }],
      coverUrl: 'https://images.igdb.com/cover/drg.webp',
      thumbnailUrl: 'https://images.igdb.com/thumb/drg.webp',
      popularity: 10_000,
      minPlayers: 2,
      maxPlayers: 8,
    })
  })

  it('stores the platforms of each candidate and refreshes them on a re-run', async () => {
    source.withCandidates([
      createCandidate({ igdbId: 1101, slug: 'multi', platforms: ['pc', 'ps5', 'switch'] }),
      createCandidate({ igdbId: 1102, slug: 'single', platforms: ['mobile'] }),
      createCandidate({ igdbId: 1103, slug: 'none', platforms: [] }),
    ])
    await buildUseCase().execute()

    const first = await catalog()
    expect(first.find((row) => row.igdbId === 1101)?.platforms).toEqual(['pc', 'ps5', 'switch'])
    expect(first.find((row) => row.igdbId === 1102)?.platforms).toEqual(['mobile'])
    // A game with none of the supported platforms is still imported and listed.
    expect(first.find((row) => row.igdbId === 1103)).toMatchObject({ platforms: [], listed: true })

    source.withCandidates([
      createCandidate({ igdbId: 1101, slug: 'multi', platforms: ['pc'] }),
      createCandidate({ igdbId: 1102, slug: 'single', platforms: ['mobile', 'switch-2'] }),
      createCandidate({ igdbId: 1103, slug: 'none', platforms: ['ps4'] }),
    ])
    await buildUseCase().execute()

    const second = await catalog()
    expect(second.find((row) => row.igdbId === 1101)?.platforms).toEqual(['pc'])
    expect(second.find((row) => row.igdbId === 1102)?.platforms).toEqual(['mobile', 'switch-2'])
    expect(second.find((row) => row.igdbId === 1103)?.platforms).toEqual(['ps4'])
  })

  it('stores the IGDB aliases and the manual ones together, normalized and without repeats or the name', async () => {
    source.withCandidates([
      createCandidate({
        igdbId: 1201,
        name: 'Counter-Strike 2',
        slug: 'cs2',
        aliases: ['CS2', 'Counter Strike 2', 'Counter-Strike: Source 2'],
      }),
      createCandidate({ igdbId: 1202, name: 'Pokémon UNITE', slug: 'unite', aliases: [] }),
      createCandidate({ igdbId: 1203, name: 'Valorant', slug: 'valorant', aliases: ['VALORANT'] }),
    ])
    const manual: GameAliases = new Map([
      [1201, ['cs2', 'cs']],
      [1202, ['Unite', 'pkmn unite']],
    ])
    await buildUseCase({ aliases: manual }).execute()

    const rows = await catalog()
    const row = (igdbId: number) => rows.find((game) => game.igdbId === igdbId)
    expect(row(1201)).toMatchObject({
      aliases: ['cs2', 'counter strike source 2', 'cs'],
      searchText: 'counter strike 2 | cs2 | counter strike source 2 | cs',
    })
    expect(row(1202)).toMatchObject({
      aliases: ['unite', 'pkmn unite'],
      searchText: 'pokemon unite | unite | pkmn unite',
    })
    expect(row(1203)).toMatchObject({ aliases: [], searchText: 'valorant' })
  })

  it('rewrites the aliases on a re-run, dropping the ones the sources no longer list', async () => {
    source.withCandidates([createCandidate({ igdbId: 1301, name: 'Dota 2', aliases: ['Dota'] })])
    await buildUseCase().execute()

    source.withCandidates([createCandidate({ igdbId: 1301, name: 'Dota 2', aliases: [] })])
    await buildUseCase().execute()

    expect((await catalog())[0]).toMatchObject({ aliases: [], searchText: 'dota 2' })
  })

  it('is idempotent on a re-run: every candidate is updated in place, none is duplicated', async () => {
    source.withCandidates(candidates(2))
    const first = await buildUseCase().execute()
    const firstIds = (await catalog()).map((row) => row.id).sort()

    const second = await buildUseCase().execute()

    expect(first.created).toBe(2)
    expect(second).toMatchObject({
      created: 0,
      updated: 2,
      delisted: 0,
      relisted: 0,
      received: 2,
      dropped: 0,
    })
    expect((await catalog()).map((row) => row.id).sort()).toEqual(firstIds)
  })

  it('updates a returning game, including its slug', async () => {
    source.withCandidates([
      createCandidate({ igdbId: 1001, name: 'League of Legends', slug: 'lol' }),
    ])
    const created = await buildUseCase().execute()
    const [before] = await catalog()

    source.withCandidates([
      createCandidate({
        igdbId: 1001,
        name: 'League of Legends',
        slug: 'league-of-legends',
        genres: [{ slug: 'moba', name: 'MOBA' }],
        coverUrl: 'https://images.igdb.com/cover/lol-2.webp',
        thumbnailUrl: 'https://images.igdb.com/thumb/lol-2.webp',
        popularitySignals: { playing: null, steamRank: null, twitchRank: null },
      }),
    ])
    const updated = await buildUseCase().execute()

    expect(created.created).toBe(1)
    expect(updated).toMatchObject({ created: 0, updated: 1 })
    expect(await catalog()).toHaveLength(1)
    expect((await catalog())[0]).toMatchObject({
      id: before?.id,
      slug: 'league-of-legends',
      coverUrl: 'https://images.igdb.com/cover/lol-2.webp',
      popularity: 0,
    })
  })

  it('delists listed games missing from the candidates and relists them when they return', async () => {
    const [gameA, gameB, gameC] = candidates(3)
    source.withCandidates([gameA!, gameB!, gameC!])
    await buildUseCase().execute()

    source.withCandidates([gameA!, gameC!])
    const delistRun = await buildUseCase().execute()

    expect(delistRun).toMatchObject({ created: 0, updated: 2, delisted: 1, relisted: 0 })
    const delisted = (await catalog()).find((row) => row.igdbId === gameB!.igdbId)
    expect(delisted?.listed).toBe(false)

    source.withCandidates([gameA!, gameB!, gameC!])
    const relistRun = await buildUseCase().execute()

    expect(relistRun).toMatchObject({ created: 0, updated: 3, delisted: 0, relisted: 1 })
    const relisted = (await catalog()).find((row) => row.igdbId === gameB!.igdbId)
    expect(relisted?.listed).toBe(true)
  })

  it('stops before writing below the absolute floor, and the override does not bypass it', async () => {
    source.withCandidates(candidates(4))
    const useCase = buildUseCase({ safety: SAFETY })

    const error = await useCase.execute().catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(CatalogImportSafetyError)
    expect(error).toMatchObject({ stop: 'below_floor' })
    expect(await catalog()).toHaveLength(0)

    const overridden = await useCase
      .execute({ overrideFractionCheck: true })
      .catch((caught: unknown) => caught)
    expect(overridden).toBeInstanceOf(CatalogImportSafetyError)
    expect(overridden).toMatchObject({ stop: 'below_floor' })
    expect(await catalog()).toHaveLength(0)
  })

  it('stops before writing below a fraction of the Listed Games; the override bypasses only that check', async () => {
    await seedListedGames(30)
    source.withCandidates(candidates(12))
    const useCase = buildUseCase({ safety: SAFETY })

    const error = await useCase.execute().catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(CatalogImportSafetyError)
    expect(error).toMatchObject({ stop: 'below_fraction' })
    expect(await catalog()).toHaveLength(30)
    expect((await catalog()).every((row) => row.name.startsWith('Seeded '))).toBe(true)

    const summary = await useCase.execute({ overrideFractionCheck: true })

    expect(summary).toMatchObject({ created: 12, delisted: 30, received: 12 })
    const rows = await catalog()
    expect(rows).toHaveLength(42)
    expect(rows.filter((row) => row.listed)).toHaveLength(12)
  })

  it('serializes concurrent runs so neither can pass the fraction check on a stale count', async () => {
    let onLocked!: () => void
    let releaseLock!: () => void
    const locked = new Promise<void>((resolve) => {
      onLocked = resolve
    })
    const release = new Promise<void>((resolve) => {
      releaseLock = resolve
    })
    const safety: CatalogImportSafety = { minimumRetainedFraction: 0.5, minimumCandidates: 1 }

    source.withCandidates(candidates(12, 2100))
    const first = new CatalogImportUseCase(
      source,
      createGatedRepository(new DrizzleGameRepository(server.app.db, server.app.clock), {
        onLocked,
        release,
      }),
      [],
      safety,
      new Map()
    )
    const firstRun = first.execute()
    await locked

    // Four candidates pass against today's empty catalog, but not against the
    // twelve the first run is listing; the lock makes the second run wait.
    const secondSource = new FakeGameCatalogSource().withCandidates(candidates(4, 2200))
    const second = new CatalogImportUseCase(
      secondSource,
      new DrizzleGameRepository(server.app.db, server.app.clock),
      [],
      safety,
      new Map()
    )
    const secondResult = second.execute().catch((error: unknown) => error)

    await waitForAdvisoryLockWaiter()
    releaseLock()
    await firstRun

    const error = await secondResult
    expect(error).toBeInstanceOf(CatalogImportSafetyError)
    expect(error).toMatchObject({ stop: 'below_fraction' })
    expect(await catalog()).toHaveLength(12)
  })

  it('applies every squad-size rule in order', async () => {
    const curated: CuratedGame[] = [
      { igdbId: 2001, name: 'Curated', minPlayers: 4, maxPlayers: 50, featuredRank: null },
    ]
    source.withCandidates([
      createCandidate({ igdbId: 2001, multiplayer: { onlineCoopMax: null, onlineMax: 10 } }),
      createCandidate({ igdbId: 2002, multiplayer: { onlineCoopMax: 8, onlineMax: 12 } }),
      createCandidate({ igdbId: 2003, multiplayer: { onlineCoopMax: 12, onlineMax: 3 } }),
      createCandidate({ igdbId: 2004, multiplayer: { onlineCoopMax: null, onlineMax: 1 } }),
      createCandidate({ igdbId: 2005, multiplayer: { onlineCoopMax: null, onlineMax: null } }),
      createCandidate({ igdbId: 2006, multiplayer: { onlineCoopMax: null, onlineMax: 50 } }),
      createCandidate({ igdbId: 2007, multiplayer: { onlineCoopMax: null, onlineMax: 40 } }),
      createCandidate({ igdbId: 2008, multiplayer: { onlineCoopMax: null, onlineMax: 2 } }),
    ])

    await buildUseCase({ curated }).execute()

    const sizes = new Map(
      (await catalog()).map((row) => [row.igdbId, { min: row.minPlayers, max: row.maxPlayers }])
    )
    expect(sizes.get(2001)).toEqual({ min: 4, max: 40 })
    expect(sizes.get(2002)).toEqual({ min: 2, max: 12 })
    expect(sizes.get(2003)).toEqual({ min: 2, max: 12 })
    expect(sizes.get(2004)).toEqual({ min: 2, max: 5 })
    expect(sizes.get(2005)).toEqual({ min: 2, max: 5 })
    expect(sizes.get(2006)).toEqual({ min: 2, max: 5 })
    expect(sizes.get(2007)).toEqual({ min: 2, max: 40 })
    expect(sizes.get(2008)).toEqual({ min: 2, max: 2 })
  })

  it('persists the curated featured ranks and clears a rank when a game leaves the list', async () => {
    source.withCandidates(candidates(2, 3001))
    await buildUseCase({
      curated: [
        { igdbId: 3001, name: 'First', minPlayers: 2, maxPlayers: 5, featuredRank: 1 },
        { igdbId: 3002, name: 'Second', minPlayers: 2, maxPlayers: 5, featuredRank: 2 },
      ],
    }).execute()

    expect(
      (await catalog())
        .map((row) => [row.igdbId, row.featuredRank])
        .sort((a, b) => Number(a[0]) - Number(b[0]))
    ).toEqual([
      [3001, 1],
      [3002, 2],
    ])

    await buildUseCase({
      curated: [{ igdbId: 3001, name: 'First', minPlayers: 2, maxPlayers: 5, featuredRank: 1 }],
    }).execute()

    expect(
      (await catalog())
        .map((row) => [row.igdbId, row.featuredRank])
        .sort((a, b) => Number(a[0]) - Number(b[0]))
    ).toEqual([
      [3001, 1],
      [3002, null],
    ])
  })

  it('never touches legacy rows without an IGDB id', async () => {
    const [legacy] = await server.app.db
      .insert(games)
      .values({
        name: 'Legacy game',
        slug: 'legacy-game',
        searchText: 'legacy game',
        coverUrl: 'https://cdn.squadzr.test/legacy.webp',
        thumbnailUrl: 'https://cdn.squadzr.test/legacy-thumb.webp',
        popularity: 7,
        listed: true,
        featuredRank: 9,
        minPlayers: 3,
        maxPlayers: 9,
      })
      .returning()

    source.withCandidates(candidates(2))
    await buildUseCase().execute()

    const after = (await catalog()).find((row) => row.id === legacy?.id)
    expect(after).toEqual(legacy)
    expect((await catalog()).filter((row) => row.igdbId === null)).toHaveLength(1)
  })

  it('rolls back every created row when one candidate fails mid-run', async () => {
    source.withCandidates([
      createCandidate({ igdbId: 4001 }),
      createCandidate({ igdbId: 4002 }),
      // Longer than the column of a YouTube id: the database refuses it mid-run.
      createCandidate({
        igdbId: 4003,
        details: createMockGameDetails({ trailerVideoId: 'x'.repeat(12) }),
      }),
    ])

    await expect(buildUseCase().execute()).rejects.toThrow()

    expect(await catalog()).toHaveLength(0)
  })

  it('rolls back updates and delists of existing rows when the run fails mid-transaction', async () => {
    await seedListedGames(2)
    const before = new Map((await catalog()).map((row) => [row.id, row]))
    expect(before.size).toBe(2)

    // 5000 would be updated and 5001, absent from the candidates, delisted; the
    // relist fails after both writes, so the transaction must undo them.
    source.withCandidates([
      createCandidate({
        igdbId: 5000,
        name: 'Seeded 5000 updated',
        slug: 'seeded-5000-updated',
        genres: [{ slug: 'shooter', name: 'Shooter' }],
        popularitySignals: { playing: 999, steamRank: null, twitchRank: null },
        multiplayer: { onlineCoopMax: null, onlineMax: 12 },
      }),
      createCandidate({ igdbId: 4001 }),
    ])

    const useCase = new CatalogImportUseCase(
      source,
      failAtRelist(new DrizzleGameRepository(server.app.db, server.app.clock)),
      [],
      SMALL_CATALOG_SAFETY,
      new Map()
    )

    await expect(useCase.execute()).rejects.toThrow('relist failed after delist')

    const after = await catalog()
    expect(after).toHaveLength(2)
    for (const row of after) {
      // toEqual covers every column, including name, slug, listed, sizes,
      // featuredRank and updatedAt.
      expect(row).toEqual(before.get(row.id))
    }
  })

  it('stores the details of each candidate and replaces them on the next run', async () => {
    const [first, second] = candidates(2)
    const details = createMockGameDetails({
      summary: 'A game.',
      developers: ['Valve'],
      similarIgdbIds: [second!.igdbId],
    })
    source.withCandidates([{ ...first!, details }, second!])
    await buildUseCase().execute()
    expect(await detailsByIgdbId()).toEqual(
      new Map([
        [first!.igdbId, expect.objectContaining({ summary: 'A game.', developers: ['Valve'] })],
        [second!.igdbId, expect.objectContaining({ summary: null, developers: [] })],
      ])
    )

    // The source dropped the summary: it leaves the catalog on this run.
    source.withCandidates([
      { ...first!, details: createMockGameDetails({ developers: ['Valve', 'Virtuos'] }) },
      second!,
    ])
    await buildUseCase().execute()

    expect((await detailsByIgdbId()).get(first!.igdbId)).toMatchObject({
      summary: null,
      developers: ['Valve', 'Virtuos'],
      similarIgdbIds: [],
    })
  })

  it('leaves games and details untouched when a run fails mid-transaction', async () => {
    const stored = createMockGameDetails({ summary: 'Before the run.' })
    source.withCandidates([createCandidate({ igdbId: 4001, details: stored })])
    await buildUseCase().execute()
    const before = { games: await catalog(), details: await detailsByIgdbId() }

    source.withCandidates([
      createCandidate({ igdbId: 4001, details: createMockGameDetails({ summary: 'After.' }) }),
      createCandidate({ igdbId: 4002 }),
    ])
    const useCase = new CatalogImportUseCase(
      source,
      failAtRelist(new DrizzleGameRepository(server.app.db, server.app.clock)),
      [],
      SMALL_CATALOG_SAFETY,
      new Map()
    )

    await expect(useCase.execute()).rejects.toThrow('relist failed after delist')

    expect({ games: await catalog(), details: await detailsByIgdbId() }).toEqual(before)
  })

  it('stores the similar games of every Listed Game that has details', async () => {
    source.withCandidates(byPopularity(3))

    await buildUseCase().execute()

    expect(await rankedByIgdbId()).toEqual(
      new Map([
        [2000, [2001, 2002]],
        [2001, [2000, 2002]],
        [2002, [2000, 2001]],
      ])
    )
  })

  it('replaces the stored similar games on the next run, without a delisted one', async () => {
    source.withCandidates(byPopularity(3))
    await buildUseCase().execute()

    // 2000 leaves the catalog and 2003 enters it, naming 2002.
    source.withCandidates([
      ...byPopularity(2, 2001),
      {
        ...byPopularity(1, 2003)[0]!,
        details: createMockGameDetails({ similarIgdbIds: [2002] }),
      },
    ])
    await buildUseCase().execute()

    const ranked = await rankedByIgdbId()
    expect(ranked.get(2001)).toEqual([2002, 2003])
    expect(ranked.get(2002)).toEqual([2001, 2003])
    expect(ranked.get(2003)).toEqual([2002, 2001])
  })

  it('empties the stored similar games of a game nothing is similar to any more', async () => {
    source.withCandidates(candidates(2))
    await buildUseCase().execute()

    source.withCandidates([
      candidates(1)[0]!,
      createCandidate({
        igdbId: 2001,
        slug: 'game-2001',
        genres: [{ slug: 'sport', name: 'Sport' }],
      }),
    ])
    await buildUseCase().execute()

    expect(await rankedByIgdbId()).toEqual(
      new Map([
        [2000, []],
        [2001, []],
      ])
    )
  })

  it.each([
    ['before the ranking', failAtRelist],
    ['after the ranking is written', failAfterStoringSimilarGames],
  ])('keeps the previous catalog and similar games when a run fails %s', async (_when, failing) => {
    source.withCandidates(candidates(2))
    await buildUseCase().execute()
    const before = { games: await catalog(), details: await detailsByIgdbId() }
    expect((await rankedByIgdbId()).get(2000)).toEqual([2001])

    source.withCandidates(candidates(3))
    const useCase = new CatalogImportUseCase(
      source,
      failing(new DrizzleGameRepository(server.app.db, server.app.clock)),
      [],
      SMALL_CATALOG_SAFETY,
      new Map()
    )

    await expect(useCase.execute()).rejects.toThrow()

    expect({ games: await catalog(), details: await detailsByIgdbId() }).toEqual(before)
  })

  it('counts duplicate candidates as received but not as written games', async () => {
    source.withCandidates([
      createCandidate({ igdbId: 6001 }),
      createCandidate({ igdbId: 6001, name: 'Duplicate' }),
      createCandidate({ igdbId: 6002 }),
    ])

    const summary = await buildUseCase().execute()

    expect(summary).toMatchObject({ received: 3, dropped: 1, created: 2 })
    expect(await catalog()).toHaveLength(2)
  })

  it('reports the candidates its source discarded as invalid, next to duplicate drops', async () => {
    source
      .withCandidates([
        createCandidate({ igdbId: 6101 }),
        createCandidate({ igdbId: 6101, name: 'Duplicate' }),
        createCandidate({ igdbId: 6102 }),
      ])
      .withInvalid(2)

    const summary = await buildUseCase().execute()

    expect(summary).toMatchObject({
      received: 3,
      dropped: 1,
      invalid: 2,
      created: 2,
    })
    expect(await catalog()).toHaveLength(2)
  })

  it('imports every batch, and skips and counts the candidates it cannot hold', async () => {
    source
      .withCandidates([
        createCandidate({ igdbId: 6201, slug: 'kept-one' }),
        createCandidate({ igdbId: 6202, slug: 'a'.repeat(101) }),
        createCandidate({ igdbId: 6203, name: 'n'.repeat(256) }),
        createCandidate({ igdbId: 6204, slug: 'a'.repeat(100), name: 'n'.repeat(255) }),
        createCandidate({ igdbId: 6205, slug: 'kept-three' }),
      ])
      .inBatchesOf(2)

    const summary = await buildUseCase().execute()

    expect(summary).toMatchObject({ created: 3, received: 3, invalid: 2 })
    expect((await catalog()).map((row) => row.igdbId).sort()).toEqual([6201, 6204, 6205])
  })

  it('imports without a chart that fails or changed its shape', async () => {
    const igdbGames = [6301, 6302].map((id) => ({
      id,
      name: `Game ${id}`,
      slug: `game-${id}`,
      cover: { image_id: `cover-${id}` },
    }))
    vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
      if (input.includes('oauth2/token')) return Response.json({ access_token: 'token' })
      if (input.includes('steampowered')) return Response.json({ response: {} })
      if (input.includes('helix/games/top')) return new Response('down', { status: 400 })
      if (input.endsWith('popularity_primitives')) {
        return Response.json([{ game_id: 6301, popularity_type: 3, value: 1 }])
      }
      return Response.json(String(init.body).includes('where id =') ? [] : igdbGames)
    })
    const failed: string[] = []
    const igdb = new IgdbGameCatalogSource({
      clientId: 'id',
      clientSecret: 'secret',
      curatedIgdbIds: [],
      clock: server.app.clock,
      sleep: async () => undefined,
      onChartFailure: (chart) => failed.push(chart),
    })

    const summary = await new CatalogImportUseCase(
      igdb,
      new DrizzleGameRepository(server.app.db, server.app.clock),
      [],
      SMALL_CATALOG_SAFETY,
      new Map()
    ).execute()

    expect(failed).toEqual(['steam', 'twitch'])
    expect(summary).toMatchObject({ created: 2, invalid: 0 })
    expect((await catalog()).map((row) => [row.igdbId, row.popularity]).sort()).toEqual([
      [6301, 10_000],
      [6302, 0],
    ])
  })

  it('wires the curated list and the safety limits through the factory', async () => {
    source.withCandidates(
      CURATED_GAMES.map((game) =>
        createCandidate({
          igdbId: game.igdbId,
          name: game.name,
          slug: `curated-${game.igdbId}`,
          multiplayer: { onlineCoopMax: null, onlineMax: 4 },
        })
      )
    )

    const summary = await createCatalogImportUseCase(
      server.app.db,
      server.app.clock,
      source
    ).execute()

    expect(summary).toMatchObject({ created: CURATED_GAMES.length, received: CURATED_GAMES.length })

    const rows = await catalog()
    expect(rows.find((row) => row.name === 'Roblox')).toMatchObject({
      minPlayers: 2,
      maxPlayers: 40,
    })
    expect(rows.filter((row) => row.featuredRank !== null)).toHaveLength(6)
    // The manual alias map is wired in too: "lol" is not a name or an IGDB alias.
    expect(rows.find((row) => row.igdbId === 115)).toMatchObject({
      aliases: ['lol'],
      searchText: 'league of legends | lol',
    })
  })
})
