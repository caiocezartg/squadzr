import type { Platform } from '@squadzr/schemas'
import type { GameDetails, GameGenre } from '@domain/entities/game.entity'

/** Multiplayer capacity as reported by the catalog source (IGDB in production). */
export interface GameMultiplayerCapacity {
  /** Largest online co-op session the game supports; null when unknown. */
  readonly onlineCoopMax: number | null
  /** Largest online session the game supports; null when unknown. */
  readonly onlineMax: number | null
}

/**
 * The raw "who plays this today" numbers a source has for one game. A signal the
 * source does not have is null; turning signals into a score is the Catalog
 * Import's job, never the source's.
 */
export interface GamePopularitySignals {
  /** Players currently playing the game, as the source's own platform counts them. */
  readonly playing: number | null
  /** Its place on Steam's most played chart, 1 first. */
  readonly steamRank: number | null
  /** Its place among Twitch's top games, 1 first. */
  readonly twitchRank: number | null
}

/** One game the Catalog Import may create, update or relist. */
export interface GameCatalogCandidate {
  readonly igdbId: number
  readonly name: string
  readonly slug: string
  readonly genres: readonly GameGenre[]
  /** Supported platforms in display order; empty when the source lists none of them. */
  readonly platforms: readonly Platform[]
  /** The source's alternative names (acronyms, regional titles); empty when it has none. */
  readonly aliases: readonly string[]
  readonly coverUrl: string
  readonly thumbnailUrl: string
  readonly multiplayer: GameMultiplayerCapacity
  readonly popularitySignals: GamePopularitySignals
  /** Empty fields when the source has none; a missing detail never drops a candidate. */
  readonly details: GameDetails
}

/** Part of the candidates of one run, plus what the source could not use in it. */
export interface GameCatalogBatch {
  readonly candidates: readonly GameCatalogCandidate[]
  /** Entries discarded by the source because a required field was missing. */
  readonly invalid: number
}

/**
 * The only seam between the Catalog Import and where games come from. The
 * production implementation queries IGDB (CCC-90); tests use a fake source.
 */
export interface IGameCatalogSource {
  /**
   * Every candidate the source currently knows, fetched fresh on every run and
   * handed over in batches, so no run holds them all at once.
   */
  fetchCandidates(): AsyncIterable<GameCatalogBatch>
}
