import { performance } from 'node:perf_hooks'
import type { CatalogEntry, UpsertGameInput } from '@domain/entities/game.entity'
import type { IGameRepository } from '@domain/repositories/game.repository'
import type {
  GameCatalogCandidate,
  IGameCatalogSource,
} from '@domain/services/game-catalog-source.interface'
import { collectCandidates } from '@application/use-cases/game/collect-candidates'
import { computePopularityScores } from '@application/use-cases/game/popularity-score'
import { rankSimilarGames } from '@application/use-cases/game/rank-similar-games'

/** No Squad can exceed 40 players; larger capacities are lobby sizes, not squads. */
const MAX_SQUAD_SIZE = 40
const FALLBACK_MIN_PLAYERS = 2
const FALLBACK_MAX_PLAYERS = 5

/** A hand-picked game: squad size and featured placement win over the source data. */
export interface CuratedGame {
  readonly igdbId: number
  readonly name: string
  readonly minPlayers: number
  readonly maxPlayers: number
  readonly featuredRank: number | null
}

/** Hand-written aliases for the acronyms IGDB lacks, keyed by IGDB id. */
export type GameAliases = ReadonlyMap<number, readonly string[]>

/** Safety limits of one run, injected by the factory so tests can pin them. */
export interface CatalogImportSafety {
  /** Minimum share of today's Listed Games the candidates must reach. */
  readonly minimumRetainedFraction: number
  /** Absolute minimum number of candidates, which also covers the first run. */
  readonly minimumCandidates: number
}

export interface CatalogImportInput {
  /** Bypasses only the fraction check; the absolute floor always applies. */
  readonly overrideFractionCheck?: boolean
}

/** One structured result of a run, logged by the entry function. */
export interface CatalogImportSummary {
  readonly created: number
  readonly updated: number
  readonly delisted: number
  readonly relisted: number
  /** Candidates the run could use, duplicates included. */
  readonly received: number
  /** Candidates ignored because their IGDB id repeated within the run. */
  readonly dropped: number
  /**
   * Candidates skipped: the source discarded them because a required field was
   * missing, or the database or the Game Page cannot hold them.
   */
  readonly invalid: number
  readonly durationMs: number
}

export interface ICatalogImportUseCase {
  execute(input?: CatalogImportInput): Promise<CatalogImportSummary>
}

export type CatalogImportSafetyStop = 'below_fraction' | 'below_floor'

export class CatalogImportSafetyError extends Error {
  constructor(
    readonly stop: CatalogImportSafetyStop,
    message: string
  ) {
    super(message)
    this.name = 'CatalogImportSafetyError'
  }
}

interface SquadSize {
  readonly minPlayers: number
  readonly maxPlayers: number
}

type ImportedEntry = CatalogEntry & { readonly igdbId: number }

function isImportedEntry(entry: CatalogEntry): entry is ImportedEntry {
  return entry.igdbId !== null
}

/**
 * Curated squad sizes win and their maximum is clamped to 40. Otherwise the
 * largest online capacity between 2 and 40 becomes the maximum, with a minimum
 * of 2. Everything else (unknown, 0/1 players, or a lobby above 40) is 2-5.
 */
function resolveSquadSize(
  candidate: GameCatalogCandidate,
  curated: CuratedGame | undefined
): SquadSize {
  if (curated) {
    return {
      minPlayers: curated.minPlayers,
      maxPlayers: Math.min(curated.maxPlayers, MAX_SQUAD_SIZE),
    }
  }

  const onlineCapacity = Math.max(
    candidate.multiplayer.onlineCoopMax ?? 0,
    candidate.multiplayer.onlineMax ?? 0
  )
  if (onlineCapacity >= 2 && onlineCapacity <= MAX_SQUAD_SIZE) {
    return { minPlayers: FALLBACK_MIN_PLAYERS, maxPlayers: onlineCapacity }
  }

  return { minPlayers: FALLBACK_MIN_PLAYERS, maxPlayers: FALLBACK_MAX_PLAYERS }
}

function toUpsertInput(
  candidate: GameCatalogCandidate,
  popularity: number,
  curated: CuratedGame | undefined,
  manualAliases: readonly string[] | undefined
): UpsertGameInput {
  const squadSize = resolveSquadSize(candidate, curated)

  return {
    igdbId: candidate.igdbId,
    name: candidate.name,
    slug: candidate.slug,
    genres: candidate.genres,
    platforms: candidate.platforms,
    aliases: [...candidate.aliases, ...(manualAliases ?? [])],
    coverUrl: candidate.coverUrl,
    thumbnailUrl: candidate.thumbnailUrl,
    popularity,
    minPlayers: squadSize.minPlayers,
    maxPlayers: squadSize.maxPlayers,
    featuredRank: curated?.featuredRank ?? null,
    details: candidate.details,
  }
}

/**
 * One Catalog Import run: fetch every candidate, then decide whether the
 * catalog survives the swap and upsert, delist, relist and rank the similar
 * games inside one locked transaction. Anything that throws leaves the catalog
 * and its ranking exactly as they were.
 */
export class CatalogImportUseCase implements ICatalogImportUseCase {
  constructor(
    private readonly source: IGameCatalogSource,
    private readonly gameRepository: IGameRepository,
    private readonly curatedGames: readonly CuratedGame[],
    private readonly safety: CatalogImportSafety,
    private readonly manualAliases: GameAliases
  ) {}

  async execute(input: CatalogImportInput = {}): Promise<CatalogImportSummary> {
    const startedAt = performance.now()
    const collected = await collectCandidates(this.source.fetchCandidates())

    const scores = computePopularityScores(collected.signals)
    const curatedByIgdbId = new Map(this.curatedGames.map((game) => [game.igdbId, game]))

    const changes = await this.gameRepository.runInTransaction(async (repository) => {
      // Wait for any concurrent run, then read once: the safety check and the
      // delist/relist sets describe the same catalog the writes replace.
      await repository.acquireCatalogImportLock()
      const existing = await repository.findCatalogEntries()
      this.assertCatalogSurvives(
        collected.igdbIds.size,
        existing.filter((entry) => entry.listed).length,
        input.overrideFractionCheck ?? false
      )

      const existingImported = existing.filter(isImportedEntry)
      const existingIgdbIds = new Set(existingImported.map((entry) => entry.igdbId))

      let created = 0
      let updated = 0
      let position = 0
      for (const batch of collected.batches()) {
        for (const candidate of batch) {
          await repository.upsertByIgdbId(
            toUpsertInput(
              candidate,
              scores[position] ?? 0,
              curatedByIgdbId.get(candidate.igdbId),
              this.manualAliases.get(candidate.igdbId)
            )
          )
          position += 1
          if (existingIgdbIds.has(candidate.igdbId)) updated += 1
          else created += 1
        }
      }

      // Only imported rows carry an IGDB id, so legacy rows can never enter
      // either list and stay untouched by delisting and relisting.
      const delistIds = existingImported
        .filter((entry) => entry.listed && !collected.igdbIds.has(entry.igdbId))
        .map((entry) => entry.igdbId)
      const relistIds = existingImported
        .filter((entry) => !entry.listed && collected.igdbIds.has(entry.igdbId))
        .map((entry) => entry.igdbId)

      const delisted = await repository.delistByIgdbIds(delistIds)
      const relisted = await repository.relistByIgdbIds(relistIds)

      // Last, so it ranks the catalog exactly as this run leaves it.
      const rankings = await rankSimilarGames(await repository.findRankingGames())
      await repository.replaceSimilarGames(rankings)

      return { created, updated, delisted, relisted }
    })

    return {
      ...changes,
      received: collected.received,
      dropped: collected.dropped,
      invalid: collected.invalid,
      durationMs: performance.now() - startedAt,
    }
  }

  /**
   * Fails before any write when the candidates cannot sustain today's catalog.
   * Call it inside the locked transaction, with the Listed Games count read from
   * the same snapshot as the writes.
   */
  private assertCatalogSurvives(
    candidateCount: number,
    listedCount: number,
    overrideFractionCheck: boolean
  ): void {
    if (candidateCount < this.safety.minimumCandidates) {
      throw new CatalogImportSafetyError(
        'below_floor',
        `Catalog Import received ${candidateCount} candidates, below the absolute floor of ${this.safety.minimumCandidates}`
      )
    }

    const minimumFromToday = listedCount * this.safety.minimumRetainedFraction
    if (!overrideFractionCheck && candidateCount < minimumFromToday) {
      throw new CatalogImportSafetyError(
        'below_fraction',
        `Catalog Import received ${candidateCount} candidates, below ${this.safety.minimumRetainedFraction * 100}% of today's ${listedCount} Listed Games`
      )
    }
  }
}
