import type {
  GameCatalogBatch,
  GameCatalogCandidate,
  IGameCatalogSource,
} from '@domain/services/game-catalog-source.interface'
import { createMockGameDetails } from '@test/mocks/game.repository.mock'

/** A valid candidate with every field set; override only what the test cares about. */
export function createCandidate(
  overrides: Partial<GameCatalogCandidate> = {}
): GameCatalogCandidate {
  return {
    igdbId: 1001,
    name: 'League of Legends',
    slug: 'league-of-legends',
    genres: [{ slug: 'moba', name: 'MOBA' }],
    platforms: ['pc'],
    aliases: [],
    coverUrl: 'https://images.igdb.com/igdb/image/upload/t_cover_big/lol.webp',
    thumbnailUrl: 'https://images.igdb.com/igdb/image/upload/t_thumb/lol.webp',
    multiplayer: { onlineCoopMax: null, onlineMax: 5 },
    popularitySignals: { playing: 100, steamRank: null, twitchRank: null },
    details: createMockGameDetails(),
    ...overrides,
  }
}

/** `count` different candidates, numbered from `firstId`. */
export function createCandidates(count: number, firstId = 7000) {
  return Array.from({ length: count }, (_, index) => {
    const igdbId = firstId + index
    return createCandidate({ igdbId, name: `Game ${igdbId}`, slug: `game-${igdbId}` })
  })
}

export class FakeGameCatalogSource implements IGameCatalogSource {
  candidates: GameCatalogCandidate[] = []
  invalid = 0
  failure: Error | null = null
  calls = 0
  private batchSize = Number.MAX_SAFE_INTEGER

  withCandidates(candidates: readonly GameCatalogCandidate[]): this {
    this.candidates = [...candidates]
    return this
  }

  /** Delivers the candidates in batches of this many, as IGDB pages do. */
  inBatchesOf(size: number): this {
    this.batchSize = size
    return this
  }

  /** Entries the source discarded before returning, as IGDB does with incomplete games. */
  withInvalid(count: number): this {
    this.invalid = count
    return this
  }

  failWith(error: Error): this {
    this.failure = error
    return this
  }

  async *fetchCandidates(): AsyncIterable<GameCatalogBatch> {
    this.calls += 1
    if (this.failure) throw this.failure

    const candidates = [...this.candidates]
    let start = 0
    do {
      yield {
        candidates: candidates.slice(start, start + this.batchSize),
        invalid: start === 0 ? this.invalid : 0,
      }
      start += this.batchSize
    } while (start < candidates.length)
  }
}
