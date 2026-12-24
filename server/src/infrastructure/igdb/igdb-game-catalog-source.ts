import { platformsFromIgdbIds } from '@squadzr/schemas'
import type { Clock } from '@domain/services/clock.interface'
import type {
  GameCatalogBatch,
  GameCatalogCandidate,
  GameMultiplayerCapacity,
  IGameCatalogSource,
} from '@domain/services/game-catalog-source.interface'
import { readJson } from '@infrastructure/http/read-json'
import { IgdbClient } from '@infrastructure/igdb/igdb-client'
import {
  igdbGamesPageSchema,
  igdbPopularityPrimitivesPageSchema,
  type IgdbGame,
  type IgdbPopularityPrimitive,
} from '@infrastructure/igdb/igdb.schemas'
import {
  buildCuratedGamesQuery,
  buildGamesPageQuery,
  buildPopularityPrimitivesQuery,
  IGDB_PAGE_SIZE,
  IGDB_POPULARITY_BATCH_SIZE,
  IGDB_POPULARITY_TYPE_PLAYING,
} from '@infrastructure/igdb/igdb-queries'
import { toGameDetails } from '@infrastructure/igdb/igdb-game-details'
import { igdbImageUrl } from '@infrastructure/igdb/igdb-images'
import {
  fetchChartRanks,
  type ChartFailureListener,
  type ChartRanks,
} from '@infrastructure/igdb/popularity-chart-ranks'
import type { Sleep } from '@infrastructure/igdb/request-pacer'

const IGDB_GAMES_URL = 'https://api.igdb.com/v4/games'
const IGDB_POPULARITY_PRIMITIVES_URL = 'https://api.igdb.com/v4/popularity_primitives'

export { IgdbRequestError } from '@infrastructure/igdb/igdb-client'
export type { Sleep }

export interface IgdbGameCatalogSourceOptions {
  readonly clientId: string
  readonly clientSecret: string
  /** Curated games fetched by id even when they miss the candidate filters. */
  readonly curatedIgdbIds: readonly number[]
  readonly clock: Clock
  readonly fetch?: typeof globalThis.fetch
  readonly sleep?: Sleep
  /** Told when a popularity chart cannot be read; the run goes on without it. */
  readonly onChartFailure?: ChartFailureListener
}

function warnChartFailure(chart: string, error: unknown): void {
  console.warn(`Catalog Import goes on without the ${chart} chart:`, error)
}

function largestCapacity(values: readonly (number | null | undefined)[]): number | null {
  const players = values.filter(
    (value): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0
  )
  return players.length > 0 ? Math.max(...players) : null
}

function toMultiplayerCapacity(game: IgdbGame): GameMultiplayerCapacity {
  const modes = game.multiplayer_modes ?? []
  return {
    onlineCoopMax: largestCapacity(modes.map((mode) => mode.onlinecoopmax)),
    onlineMax: largestCapacity(modes.map((mode) => mode.onlinemax)),
  }
}

const EXECUTABLE_NAME = /\.(?:exe|app|bin|sh)$/i
const PATH_SEPARATOR = /[\\/]/

/**
 * Whether an IGDB alternative name is something a player would type. IGDB also
 * lists executable names ("cs2.exe") and paths ("TslGame\Binaries\Win64\ExecPubg.exe"),
 * which would only bloat a Game's search text.
 */
export function isSearchableAlternativeName(name: string): boolean {
  return !EXECUTABLE_NAME.test(name) && !PATH_SEPARATOR.test(name)
}

/**
 * The non-blank alternative names IGDB lists for a game, trimmed and without the
 * executable names and paths; empty when the field is absent.
 */
function toAliases(game: IgdbGame): string[] {
  return (game.alternative_names ?? [])
    .map((alternative) => alternative.name?.trim() ?? '')
    .filter((name) => name !== '' && isSearchableAlternativeName(name))
}

/** A candidate before the popularity signals are fetched for it. */
type CandidateWithoutSignals = Omit<GameCatalogCandidate, 'popularitySignals'>

/** Keeps the highest Playing value per game; the other types are ignored. */
function toPlayingByGame(rows: readonly IgdbPopularityPrimitive[]): Map<number, number> {
  const byGame = new Map<number, number>()

  for (const row of rows) {
    if (row.popularity_type !== IGDB_POPULARITY_TYPE_PLAYING) continue
    byGame.set(row.game_id, Math.max(byGame.get(row.game_id) ?? 0, row.value))
  }

  return byGame
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size))
  }
  return chunks
}

/**
 * The IGDB implementation of the Game Catalog Source (CCC-90): one Twitch app
 * access token per run, paced and retried IGDB v4 games pages, the popularity
 * signals of every candidate (IGDB Playing and the Steam and Twitch charts), and
 * IGDB image URLs. Nothing outside `infrastructure/igdb` talks to IGDB or builds
 * its URLs.
 */
export class IgdbGameCatalogSource implements IGameCatalogSource {
  private readonly client: IgdbClient

  constructor(private readonly options: IgdbGameCatalogSourceOptions) {
    this.client = new IgdbClient(options)
  }

  /** One batch per games page, so the raw pages of a run never pile up. */
  async *fetchCandidates(): AsyncIterable<GameCatalogBatch> {
    const accessToken = await this.client.requestAccessToken()
    const charts = await fetchChartRanks({
      client: this.client,
      accessToken,
      fetch: this.options.fetch ?? globalThis.fetch,
      onFailure: this.options.onChartFailure ?? warnChartFailure,
    })
    const taken = new Set<number>()

    for await (const page of this.fetchGamePages(accessToken)) {
      yield await this.toBatch(accessToken, page, charts, taken)
    }
  }

  /**
   * The candidate query in pages of 500 until a short page, then the curated ids
   * in one explicit query, bypassing the filters. The run's single
   * `releasedBefore` makes every page filter alike.
   */
  private async *fetchGamePages(accessToken: string): AsyncIterable<IgdbGame[]> {
    const releasedBefore = this.options.clock.now()

    for (let offset = 0; ; offset += IGDB_PAGE_SIZE) {
      const query = buildGamesPageQuery({ releasedBefore, offset })
      const page = await this.requestGamesPage(accessToken, query)
      yield page
      if (page.length < IGDB_PAGE_SIZE) break
    }

    if (this.options.curatedIgdbIds.length === 0) return
    const query = buildCuratedGamesQuery(this.options.curatedIgdbIds)
    yield await this.requestGamesPage(accessToken, query)
  }

  /** The candidates of a page that no earlier page had, with their popularity signals. */
  private async toBatch(
    accessToken: string,
    page: readonly IgdbGame[],
    charts: ChartRanks,
    taken: Set<number>
  ): Promise<GameCatalogBatch> {
    const found: CandidateWithoutSignals[] = []
    let invalid = 0

    for (const game of page) {
      const candidate = this.toCandidate(game)
      if (!candidate) invalid += 1
      else if (!taken.has(candidate.igdbId)) {
        taken.add(candidate.igdbId)
        found.push(candidate)
      }
    }

    const playing = await this.fetchPlaying(
      accessToken,
      found.map((candidate) => candidate.igdbId)
    )
    const candidates = found.map((candidate) => ({
      ...candidate,
      popularitySignals: {
        playing: playing.get(candidate.igdbId) ?? null,
        steamRank: charts.steam.get(candidate.igdbId) ?? null,
        twitchRank: charts.twitch.get(candidate.igdbId) ?? null,
      },
    }))

    return { candidates, invalid }
  }

  /** The Playing rows of these games, batched by id and paged within each batch. */
  private async fetchPlaying(
    accessToken: string,
    igdbIds: readonly number[]
  ): Promise<Map<number, number>> {
    const rows: IgdbPopularityPrimitive[] = []
    for (const batch of chunk(igdbIds, IGDB_POPULARITY_BATCH_SIZE)) {
      for (let offset = 0; ; offset += IGDB_PAGE_SIZE) {
        const page = await this.requestPopularityPrimitives(accessToken, batch, offset)
        rows.push(...page)
        if (page.length < IGDB_PAGE_SIZE) break
      }
    }
    return toPlayingByGame(rows)
  }

  private async requestPopularityPrimitives(
    accessToken: string,
    igdbIds: readonly number[],
    offset: number
  ): Promise<IgdbPopularityPrimitive[]> {
    const response = await this.client.query(
      IGDB_POPULARITY_PRIMITIVES_URL,
      accessToken,
      buildPopularityPrimitivesQuery(igdbIds, offset)
    )
    return readJson(response, igdbPopularityPrimitivesPageSchema, 'IGDB popularity primitives page')
  }

  private async requestGamesPage(accessToken: string, query: string): Promise<IgdbGame[]> {
    const response = await this.client.query(IGDB_GAMES_URL, accessToken, query)
    return readJson(response, igdbGamesPageSchema, 'IGDB games page')
  }

  /** Maps one IGDB game, or null when it is missing its name, slug or cover. */
  private toCandidate(game: IgdbGame): CandidateWithoutSignals | null {
    const name = game.name?.trim()
    const slug = game.slug?.trim()
    const imageId = game.cover?.image_id?.trim()

    if (!name || !slug || !imageId) return null

    return {
      igdbId: game.id,
      name,
      slug,
      genres: (game.genres ?? []).map((genre) => ({ slug: genre.slug, name: genre.name })),
      platforms: platformsFromIgdbIds(game.platforms ?? []),
      aliases: toAliases(game),
      coverUrl: igdbImageUrl(imageId, 'cover_big_2x'),
      thumbnailUrl: igdbImageUrl(imageId, 'cover_small_2x'),
      multiplayer: toMultiplayerCapacity(game),
      details: toGameDetails(game),
    }
  }
}
