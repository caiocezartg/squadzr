import { normalizeSearchText } from '@squadzr/schemas'
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  isNotNull,
  sql,
  type SQL,
} from 'drizzle-orm'
import { alias, union } from 'drizzle-orm/pg-core'
import type {
  CatalogEntry,
  CatalogPage,
  Game,
  GameDetails,
  GameFacet,
  PopularGame,
  PopularGames,
  RankingGame,
  SearchedGame,
  SimilarGamesRanking,
  StoredGameDetails,
  StoredSimilarGame,
  UpsertGameInput,
} from '@domain/entities/game.entity'
import type {
  FindCatalogPageInput,
  FindGameBySlugInput,
  FindListedSimilarGamesInput,
  FindPopularGamesInput,
  IGameRepository,
  SearchGamesInput,
} from '@domain/repositories/game.repository'
import type { Clock } from '@domain/services/clock.interface'
import type { Database } from '@infrastructure/database/drizzle'
import { buildSearchText, normalizeAliases } from '@domain/services/search-text'
import { gameDetails } from '@infrastructure/database/schema/game-details'
import { games, type GameRow } from '@infrastructure/database/schema/games'
import { rooms } from '@infrastructure/database/schema/rooms'
import { catalogFilters, catalogOrder } from './game-catalog-sql'
import {
  gameSearchMatch,
  playerSearchRelevance,
  runPlayerSearch,
  type SearchExecutor,
} from './game-search-sql'
import { mapDetailsRow, toDetailsColumns } from './game-details-mapping'
import { validOpenRoomCondition } from './open-room-rules'

/**
 * The year of the release date the details of the outer `games` row hold, null without
 * details or without a date.
 */
function releaseYearOf(executor: SearchExecutor) {
  const releaseYear = executor
    .select({ year: sql`EXTRACT(YEAR FROM ${gameDetails.releaseDate})::int` })
    .from(gameDetails)
    .where(eq(gameDetails.gameId, games.id))

  return sql<number | null>`(${releaseYear})`
}

/**
 * The rows Game Search reads: a Game with its release year. A subquery, not a join:
 * PostgreSQL then reads the details of the Games within the limit only, not of every match
 * it sorts.
 */
function selectSearchRows(executor: SearchExecutor) {
  return executor
    .select({ ...getTableColumns(games), releaseYear: releaseYearOf(executor) })
    .from(games)
}

function mapSearchRow(row: GameRow & { releaseYear: number | null }): SearchedGame {
  return { ...mapRowToEntity(row), releaseYear: row.releaseYear }
}

/**
 * The Listed Games matching a normalized `term`, ranked by how it matched. With
 * `withSimilarity` the caller has set `pg_trgm.word_similarity_threshold` on this
 * connection, which `<%` reads.
 */
async function selectGamesByTerm(
  executor: SearchExecutor,
  term: string,
  limit: number,
  withSimilarity: boolean
): Promise<SearchedGame[]> {
  const result = await selectSearchRows(executor)
    .where(and(eq(games.listed, true), gameSearchMatch(term, withSimilarity)))
    .orderBy(...playerSearchRelevance(term), desc(games.popularity), asc(games.name), asc(games.id))
    .limit(limit)

  return result.map(mapSearchRow)
}

/**
 * The statements the repository issues, shared by the root connection and a
 * transaction handle so one import can bind every write to the same connection.
 */
type DatabaseExecutor = Pick<Database, 'select' | 'insert' | 'update' | 'delete' | 'execute'>

/**
 * Application-wide key of the advisory lock that serializes Catalog Import
 * transactions. Any run taking it waits for the previous run to commit.
 */
const CATALOG_IMPORT_LOCK_KEY = 89_001

/** How many games one read for the ranking maps, so it never holds the event loop for long. */
const RANKING_READ_PAGE = 5_000

/** How many stored similar games one statement writes: two parameters each. */
const SIMILAR_GAMES_WRITE_BATCH = 1_000

/** How many tags the landing shows next to a Game. */
const POPULAR_GAME_TAG_LIMIT = 3

// The slug lookup and the popular list use the same Listed candidates and
// tie-break. A Game can lead by Open Squads while another owns its slug.
const slugCandidate = alias(games, 'slug_candidate')
const slugOrder = [desc(slugCandidate.popularity), asc(slugCandidate.id)]

function listedBySlug(slug: string | typeof games.slug) {
  return and(eq(slugCandidate.listed, true), eq(slugCandidate.slug, slug))
}

/**
 * Featured Games first (NULLs sort last), then by popularity and name. It is the
 * order of `games_listed_order_idx`, so the first Listed Games are read from it.
 */
const listedOrder = [
  asc(games.featuredRank),
  desc(games.popularity),
  asc(games.name),
  asc(games.id),
]

/**
 * Ranks the tags of a Game's Open Squads by how many Squads use them, then
 * alphabetically, and keeps the first three. A Squad that repeats a tag still
 * counts as one use.
 */
function rankTopTags(roomTags: readonly (readonly string[])[]): string[] {
  const uses = new Map<string, number>()
  for (const tags of roomTags) {
    for (const tag of new Set(tags)) uses.set(tag, (uses.get(tag) ?? 0) + 1)
  }

  return [...uses.entries()]
    .sort(([leftTag, leftUses], [rightTag, rightUses]) => {
      if (leftUses !== rightUses) return rightUses - leftUses
      if (leftTag === rightTag) return 0
      return leftTag < rightTag ? -1 : 1
    })
    .slice(0, POPULAR_GAME_TAG_LIMIT)
    .map(([tag]) => tag)
}

/**
 * Aggregates valid Open Squads per Game into a subquery shared by `findPopular`
 * and `findBySlug`. JSON keeps each Open Squad's tag array; PostgreSQL's
 * `array_agg` refuses empty arrays and mixed dimensionalities.
 */
function buildOpenSquadsSubquery(executor: DatabaseExecutor, now: Date) {
  return executor
    .select({
      gameId: rooms.gameId,
      openSquadCount: sql<number>`count(*)`.mapWith(Number).as('open_squad_count'),
      roomTags: sql<string[][]>`jsonb_agg(${rooms.tags})`.as('room_tags'),
    })
    .from(rooms)
    .where(validOpenRoomCondition(now))
    .groupBy(rooms.gameId)
    .as('open_squads')
}

/** The Open Squad columns of a Game joined to that subquery; zero and empty without one. */
function openSquadColumns(openSquads: ReturnType<typeof buildOpenSquadsSubquery>) {
  return {
    openSquadCount: sql<number>`coalesce(${openSquads.openSquadCount}, 0)`.mapWith(Number),
    roomTags: sql<string[][]>`coalesce(${openSquads.roomTags}, '[]'::jsonb)`,
  }
}

/** The Open Squad count of each Game that has one, `gameIds` only when given; no tags are read. */
function buildOpenSquadCountSubquery(
  executor: SearchExecutor,
  now: Date,
  gameIds?: readonly string[]
) {
  return executor
    .select({
      gameId: rooms.gameId,
      openSquadCount: sql<number>`count(*)`.mapWith(Number).as('open_squad_count'),
    })
    .from(rooms)
    .where(and(gameIds && inArray(rooms.gameId, [...gameIds]), validOpenRoomCondition(now)))
    .groupBy(rooms.gameId)
    .as('open_squad_counts')
}

/**
 * Whether the `games` row of the outer statement owns its slug: one indexed
 * lookup per returned row, under the slug lookup's tie-break.
 */
function ownsSlug(executor: SearchExecutor) {
  const ownerId = executor
    .select({ id: slugCandidate.id })
    .from(slugCandidate)
    .where(listedBySlug(games.slug))
    .orderBy(...slugOrder)
    .limit(1)

  return sql<boolean>`${games.id} = (${ownerId})`
}

/** How a search narrows the catalog and ranks what is left. */
interface CatalogSearch {
  readonly match: SQL
  readonly relevance: readonly SQL[]
}

/**
 * One page of the catalog with its totals. The page's ids come first, in a subquery that
 * sorts only what the order reads; the Games, their release years and their slug owners are
 * then read for those ids alone, however deep the page is.
 */
async function selectCatalogPage(
  executor: SearchExecutor,
  input: FindCatalogPageInput,
  search?: CatalogSearch
): Promise<CatalogPage> {
  const openSquads = buildOpenSquadCountSubquery(executor, input.now)
  const openSquadCount = sql<number>`coalesce(${openSquads.openSquadCount}, 0)`
  const matches = and(
    eq(games.listed, true),
    catalogFilters(input),
    input.onlyWithOpenSquads ? isNotNull(openSquads.gameId) : undefined,
    search?.match
  )
  const order = catalogOrder(input.sort, search?.relevance ?? [], openSquadCount)

  const page = executor
    .select({
      id: games.id,
      openSquadCount: openSquadCount.mapWith(Number).as('page_open_squad_count'),
      position: sql<number>`row_number() over (order by ${sql.join(order, sql`, `)})`.as(
        'position'
      ),
    })
    .from(games)
    .leftJoin(openSquads, eq(openSquads.gameId, games.id))
    .where(matches)
    .orderBy(...order)
    .limit(input.limit)
    .offset(input.offset)
    .as('page')

  const rows = await executor
    .select({
      game: { ...getTableColumns(games), releaseYear: releaseYearOf(executor) },
      openSquadCount: page.openSquadCount,
      isCanonicalForSlug: ownsSlug(executor),
    })
    .from(page)
    .innerJoin(games, eq(games.id, page.id))
    .orderBy(page.position)

  const total = executor
    .select({ total: sql`count(*)` })
    .from(games)
    .leftJoin(openSquads, eq(openSquads.gameId, games.id))
    .where(matches)
  // Apart from the page: one past the end has no row to carry them.
  const [totals] = await executor
    .select({
      totalGames: sql<number>`count(*)`.mapWith(Number),
      total: sql<number>`(${total})`.mapWith(Number),
    })
    .from(games)
    .where(eq(games.listed, true))

  return {
    totalGames: totals?.totalGames ?? 0,
    total: totals?.total ?? 0,
    games: rows.map((row) => ({ ...row, game: mapSearchRow(row.game) })),
  }
}

function mapPopularGameRow(row: {
  game: GameRow
  openSquadCount: number
  roomTags: string[][]
}): PopularGame {
  return {
    game: mapRowToEntity(row.game),
    openSquadCount: row.openSquadCount,
    topTags: rankTopTags(row.roomTags),
  }
}

export function mapRowToEntity(row: GameRow): Game {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    igdbId: row.igdbId,
    genres: row.genres,
    aliases: row.aliases,
    platforms: row.platforms,
    coverUrl: row.coverUrl,
    thumbnailUrl: row.thumbnailUrl,
    popularity: row.popularity,
    listed: row.listed,
    featuredRank: row.featuredRank,
    minPlayers: row.minPlayers,
    maxPlayers: row.maxPlayers,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export class DrizzleGameRepository implements IGameRepository {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly executor: DatabaseExecutor = db
  ) {}

  async findById(id: string): Promise<Game | null> {
    const result = await this.executor.select().from(games).where(eq(games.id, id)).limit(1)
    const row = result[0]
    return row ? mapRowToEntity(row) : null
  }

  async findCatalogEntries(): Promise<CatalogEntry[]> {
    return this.executor.select({ igdbId: games.igdbId, listed: games.listed }).from(games)
  }

  async search({ search = '', limit }: SearchGamesInput): Promise<SearchedGame[]> {
    const term = normalizeSearchText(search)
    return term === '' ? this.listSuggestions(limit) : this.searchByTerm(term, limit)
  }

  /** No usable term: the Featured Games first, then the rest by popularity. */
  private async listSuggestions(limit: number): Promise<SearchedGame[]> {
    const result = await selectSearchRows(this.executor)
      .where(eq(games.listed, true))
      .orderBy(...listedOrder)
      .limit(limit)

    return result.map(mapSearchRow)
  }

  /**
   * `term` is already normalized, so it holds no LIKE wildcard. A Game matches
   * when its search text contains the term or, from three letters on, when a word
   * of it is similar enough: 0.7 for three or four letters, 0.5 from five. When a
   * Listed Game has the term as its name or an alias, the similar ones are left
   * out. Results are ranked by how the term matched.
   */
  private async searchByTerm(term: string, limit: number): Promise<SearchedGame[]> {
    return runPlayerSearch(this.db, term, (executor, keepsSimilar) =>
      selectGamesByTerm(executor, term, limit, keepsSimilar)
    )
  }

  async findCatalogPage(input: FindCatalogPageInput): Promise<CatalogPage> {
    const term = normalizeSearchText(input.search ?? '')
    if (term === '') return selectCatalogPage(this.executor, input)

    return runPlayerSearch(this.db, term, (executor, keepsSimilar) =>
      selectCatalogPage(executor, input, {
        match: gameSearchMatch(term, keepsSimilar),
        relevance: playerSearchRelevance(term),
      })
    )
  }

  async findPopular({ limit, now }: FindPopularGamesInput): Promise<PopularGames> {
    // Aggregate first, over the Open Rooms only: a Game with no Open Squad
    // never enters this grouping, and the LEFT JOIN below gives it a zero count.
    const openSquads = buildOpenSquadsSubquery(this.executor, now)
    const squadColumns = openSquadColumns(openSquads)

    // One cheap count over the catalog, not a window over every aggregated Game.
    const totalGames =
      sql<number>`(select count(*) from ${games} where ${games.listed} = true)`.mapWith(Number)

    // Only these can make the list: the Games with an Open Squad and the first
    // `limit` Listed Games. Ordering them alone spares sorting the whole catalog.
    const contenders = union(
      this.executor.select({ id: rooms.gameId }).from(rooms).where(validOpenRoomCondition(now)),
      this.executor
        .select({ id: games.id })
        .from(games)
        .where(eq(games.listed, true))
        .orderBy(...listedOrder)
        .limit(limit)
    )

    const result = await this.executor
      .select({
        game: games,
        ...squadColumns,
        // Resolved per row, even when the owner falls outside the popular page.
        isCanonicalForSlug: ownsSlug(this.executor),
        totalGames,
      })
      .from(games)
      .leftJoin(openSquads, eq(openSquads.gameId, games.id))
      .where(and(eq(games.listed, true), inArray(games.id, contenders)))
      // On a quiet day the Featured Games fill the list first.
      .orderBy(desc(squadColumns.openSquadCount), ...listedOrder)
      .limit(limit)

    return {
      totalGames: result[0]?.totalGames ?? 0,
      games: result.map((row) => ({
        ...mapPopularGameRow(row),
        isCanonicalForSlug: row.isCanonicalForSlug,
      })),
    }
  }

  async findBySlug({ slug, now }: FindGameBySlugInput): Promise<PopularGame[]> {
    const openSquads = buildOpenSquadsSubquery(this.executor, now)

    const result = await this.executor
      .select({ game: slugCandidate, ...openSquadColumns(openSquads) })
      .from(slugCandidate)
      .leftJoin(openSquads, eq(openSquads.gameId, slugCandidate.id))
      .where(listedBySlug(slug))
      .orderBy(...slugOrder)

    return result.map(mapPopularGameRow)
  }

  async findDetails(gameId: string): Promise<StoredGameDetails | null> {
    const [row] = await this.executor
      .select()
      .from(gameDetails)
      .where(eq(gameDetails.gameId, gameId))
      .limit(1)

    return row ? mapDetailsRow(row) : null
  }

  async findListedSimilarGames({
    ids,
    now,
  }: FindListedSimilarGamesInput): Promise<StoredSimilarGame[]> {
    if (ids.length === 0) return []

    const openSquads = buildOpenSquadCountSubquery(this.executor, now, ids)

    return this.executor
      .select({
        id: games.id,
        name: games.name,
        slug: games.slug,
        coverUrl: games.coverUrl,
        openSquadCount: sql<number>`coalesce(${openSquads.openSquadCount}, 0)`.mapWith(Number),
      })
      .from(games)
      .leftJoin(openSquads, eq(openSquads.gameId, games.id))
      .where(and(inArray(games.id, [...ids]), eq(games.listed, true)))
  }

  async findRankingGames(): Promise<RankingGame[]> {
    const found: RankingGame[] = []
    let page: RankingGame[]
    do {
      page = await this.readRankingPage(found.at(-1)?.id)
      found.push(...page)
    } while (page.length === RANKING_READ_PAGE)

    return found
  }

  private async readRankingPage(afterId: string | undefined): Promise<RankingGame[]> {
    return this.executor
      .select({
        id: games.id,
        igdbId: games.igdbId,
        slug: games.slug,
        popularity: games.popularity,
        genres: games.genres,
        gameModes: sql<GameFacet[]>`coalesce(${gameDetails.gameModes}, '[]'::jsonb)`,
        perspectives: sql<GameFacet[]>`coalesce(${gameDetails.perspectives}, '[]'::jsonb)`,
        similarIgdbIds: gameDetails.similarIgdbIds,
      })
      .from(games)
      .leftJoin(gameDetails, eq(gameDetails.gameId, games.id))
      .where(and(eq(games.listed, true), afterId ? gt(games.id, afterId) : undefined))
      .orderBy(asc(games.id))
      .limit(RANKING_READ_PAGE)
  }

  async replaceSimilarGames(rankings: readonly SimilarGamesRanking[]): Promise<void> {
    for (let start = 0; start < rankings.length; start += SIMILAR_GAMES_WRITE_BATCH) {
      const rows = rankings
        .slice(start, start + SIMILAR_GAMES_WRITE_BATCH)
        .map(
          ({ gameId, similarGameIds }) =>
            sql`(${gameId}::uuid, ${sql.param([...similarGameIds])}::uuid[])`
        )

      // SET takes the column's bare name; drizzle would qualify it.
      await this.executor.execute(sql`
        update ${gameDetails}
        set ${sql.identifier(gameDetails.similarGameIds.name)} = ranked.similar_game_ids
        from (values ${sql.join(rows, sql`, `)}) as ranked (game_id, similar_game_ids)
        where ${gameDetails.gameId} = ranked.game_id
      `)
    }
  }

  async upsertByIgdbId(input: UpsertGameInput): Promise<Game> {
    // The game and its details commit together, also for a caller outside a transaction.
    if (this.executor === this.db) {
      return this.runInTransaction((repository) => repository.upsertByIgdbId(input))
    }

    const game = await this.upsertGameRow(input)
    await this.replaceDetails(game.id, input.details)
    return game
  }

  private async replaceDetails(gameId: string, details: GameDetails): Promise<void> {
    const columns = toDetailsColumns(details)
    await this.executor
      .insert(gameDetails)
      .values({ gameId, ...columns })
      .onConflictDoUpdate({ target: gameDetails.gameId, set: columns })
  }

  private async upsertGameRow(input: UpsertGameInput): Promise<Game> {
    const aliases = normalizeAliases(input.name, input.aliases)
    const columns = {
      name: input.name,
      slug: input.slug,
      genres: [...input.genres],
      platforms: [...input.platforms],
      aliases,
      searchText: buildSearchText(input.name, aliases),
      coverUrl: input.coverUrl,
      thumbnailUrl: input.thumbnailUrl,
      popularity: input.popularity,
      minPlayers: input.minPlayers,
      maxPlayers: input.maxPlayers,
      featuredRank: input.featuredRank,
    }
    const result = await this.executor
      .insert(games)
      .values({ igdbId: input.igdbId, ...columns })
      .onConflictDoUpdate({
        target: games.igdbId,
        set: { ...columns, updatedAt: this.clock.now() },
      })
      .returning()

    const row = result[0]
    if (!row) {
      throw new Error('Failed to upsert game')
    }
    return mapRowToEntity(row)
  }

  async countListed(): Promise<number> {
    const [row] = await this.executor
      .select({ total: sql<number>`count(*)::int` })
      .from(games)
      .where(eq(games.listed, true))

    return row?.total ?? 0
  }

  async delistByIgdbIds(igdbIds: readonly number[]): Promise<number> {
    if (igdbIds.length === 0) return 0

    const rows = await this.executor
      .update(games)
      .set({ listed: false, updatedAt: this.clock.now() })
      .where(and(inArray(games.igdbId, [...igdbIds]), eq(games.listed, true)))
      .returning({ id: games.id })

    return rows.length
  }

  async relistByIgdbIds(igdbIds: readonly number[]): Promise<number> {
    if (igdbIds.length === 0) return 0

    const rows = await this.executor
      .update(games)
      .set({ listed: true, updatedAt: this.clock.now() })
      .where(and(inArray(games.igdbId, [...igdbIds]), eq(games.listed, false)))
      .returning({ id: games.id })

    return rows.length
  }

  async acquireCatalogImportLock(): Promise<void> {
    await this.executor.execute(sql`select pg_advisory_xact_lock(${CATALOG_IMPORT_LOCK_KEY})`)
  }

  async runInTransaction<T>(work: (repository: IGameRepository) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work(new DrizzleGameRepository(this.db, this.clock, tx)))
  }
}
