import type { Platform } from '@squadzr/schemas'

export interface GameGenre {
  readonly slug: string
  readonly name: string
}

/** A game mode or a player perspective, translated by its slug like a genre. */
export type GameFacet = GameGenre

/** One screenshot or artwork: large for the player, small for the thumbnail. */
export interface GameScreenshot {
  readonly url: string
  readonly thumbUrl: string
}

/** The only external pages a Game links to, both `https:`. */
export interface GameLinks {
  readonly officialSite: string | null
  readonly steam: string | null
}

/**
 * What the Game Page presents about a Game, kept apart from the Game so catalog
 * and board reads never load it. Texts are the catalog source's, in English.
 */
export interface GameDetails {
  readonly summary: string | null
  /** Calendar date in UTC, `YYYY-MM-DD`. */
  readonly releaseDate: string | null
  readonly developers: readonly string[]
  readonly gameModes: readonly GameFacet[]
  readonly perspectives: readonly GameFacet[]
  readonly screenshots: readonly GameScreenshot[]
  readonly trailerVideoId: string | null
  readonly links: GameLinks
  /** IGDB ids of the games the source calls similar: one signal of the similar games ranking. */
  readonly similarIgdbIds: readonly number[]
}

export interface Game {
  readonly id: string
  readonly name: string
  readonly slug: string
  readonly igdbId: number | null
  readonly genres: readonly GameGenre[]
  /** Nicknames and acronyms Game Search matches, normalized as stored; empty when it has none. */
  readonly aliases: readonly string[]
  /** Supported platforms the Game runs on, in display order; empty when it has none. */
  readonly platforms: readonly Platform[]
  readonly coverUrl: string
  readonly thumbnailUrl: string
  readonly popularity: number
  readonly listed: boolean
  readonly featuredRank: number | null
  readonly minPlayers: number
  readonly maxPlayers: number
  readonly createdAt: Date
  readonly updatedAt: Date
}

/** One entry of the landing's popular games list. */
export interface PopularGame {
  readonly game: Game
  /** Open Squads on this Game at the instant the list was read. */
  readonly openSquadCount: number
  /** At most three tags, ranked by use across the Open Squads, then alphabetically. */
  readonly topTags: string[]
  /** Wins the tie-break among Listed Games with this slug. Its format can still be invalid. */
  readonly isCanonicalForSlug?: boolean
}

/** Another Game as the Game Page lists it next to one. */
export type SimilarGame = Pick<Game, 'name' | 'slug' | 'coverUrl'>

/** A Listed Game as the similar games ranking reads it. */
export interface SimilarGameCandidate
  extends
    Pick<Game, 'id' | 'igdbId' | 'name' | 'slug' | 'coverUrl' | 'popularity' | 'genres'>,
    Pick<GameDetails, 'gameModes' | 'perspectives'> {
  /** Open Squads on this Game at the instant it was read. */
  readonly openSquadCount: number
}

export interface PopularGames {
  /** Every Listed Game in the catalog, not just the returned page. */
  readonly totalGames: number
  readonly games: PopularGame[]
}

/**
 * The Game fields a Squad carries so a client can render its game, and the board
 * search it by alias, without a second read. Legacy Games (no IGDB identity, empty
 * genres) have the same shape.
 */
export type GameSummary = Pick<
  Game,
  'id' | 'name' | 'slug' | 'genres' | 'aliases' | 'coverUrl' | 'thumbnailUrl'
>

/**
 * Full catalog state of an imported game. `listed` is deliberately absent: the
 * Catalog Import relists returning games explicitly, and an upsert must not
 * flip a delisted game back to listed.
 */
export interface UpsertGameInput {
  readonly igdbId: number
  readonly name: string
  readonly slug: string
  readonly genres: readonly GameGenre[]
  readonly platforms: readonly Platform[]
  /** Nicknames and acronyms Game Search also matches; raw, the repository normalizes them. */
  readonly aliases: readonly string[]
  readonly coverUrl: string
  readonly thumbnailUrl: string
  readonly popularity: number
  readonly minPlayers: number
  readonly maxPlayers: number
  readonly featuredRank: number | null
  /** Replaces the Game's stored details, so one the source dropped leaves the catalog. */
  readonly details: GameDetails
}
