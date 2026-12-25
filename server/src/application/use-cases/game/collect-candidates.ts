import { constants, deflateSync, inflateSync } from 'node:zlib'
import type {
  GameCatalogBatch,
  GameCatalogCandidate,
  GamePopularitySignals,
} from '@domain/services/game-catalog-source.interface'
import { canNameGamePage } from './game-page-slug'

/** The longest name the catalog stores, in characters. */
const GAME_NAME_MAX_LENGTH = 255

/** What one run keeps of its candidates between fetching and writing them. */
export interface CollectedCandidates {
  /** The IGDB ids of the kept candidates. */
  readonly igdbIds: ReadonlySet<number>
  /** Their popularity signals, in the order {@link batches} hands them out. */
  readonly signals: readonly GamePopularitySignals[]
  /** Candidates the run could use, duplicates included. */
  readonly received: number
  /** Candidates ignored because their IGDB id repeated within the run. */
  readonly dropped: number
  /** Candidates the source discarded, and those the catalog cannot hold. */
  readonly invalid: number
  /** The kept candidates again, one batch unpacked at a time. */
  batches(): Iterable<readonly GameCatalogCandidate[]>
}

/** Whether the database and the Game Page can hold this candidate. */
function canBeHeld({ slug, name }: GameCatalogCandidate): boolean {
  return canNameGamePage(slug) && [...name].length <= GAME_NAME_MAX_LENGTH
}

/** A batch waiting to be written: compressed, it is a small part of its size as objects. */
function pack(batch: readonly GameCatalogCandidate[]): Buffer {
  return deflateSync(JSON.stringify(batch), { level: constants.Z_BEST_SPEED })
}

/** A candidate holds only JSON values, so it comes back as it went in. */
function unpack(packed: Buffer): GameCatalogCandidate[] {
  return JSON.parse(inflateSync(packed).toString()) as GameCatalogCandidate[]
}

/**
 * Reads every batch of a run and keeps the first candidate of each IGDB id the
 * catalog can hold. Only the ids and the popularity signals stay unpacked: the
 * scores and the safety check need them all, the rest is needed a batch at a time.
 */
export async function collectCandidates(
  fetched: AsyncIterable<GameCatalogBatch>
): Promise<CollectedCandidates> {
  const seen = new Set<number>()
  const igdbIds = new Set<number>()
  const signals: GamePopularitySignals[] = []
  const packed: Buffer[] = []
  let received = 0
  let dropped = 0
  let invalid = 0

  for await (const batch of fetched) {
    invalid += batch.invalid
    const kept: GameCatalogCandidate[] = []

    for (const candidate of batch.candidates) {
      if (seen.has(candidate.igdbId)) {
        dropped += 1
        received += 1
        continue
      }
      seen.add(candidate.igdbId)
      if (!canBeHeld(candidate)) {
        invalid += 1
        continue
      }
      received += 1
      igdbIds.add(candidate.igdbId)
      signals.push(candidate.popularitySignals)
      kept.push(candidate)
    }

    if (kept.length > 0) packed.push(pack(kept))
  }

  return {
    igdbIds,
    signals,
    received,
    dropped,
    invalid,
    *batches() {
      for (const batch of packed) yield unpack(batch)
    },
  }
}
