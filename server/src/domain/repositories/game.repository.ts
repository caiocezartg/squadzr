import type { GameSquadSize, GamesCatalogSort, Platform } from '@squadzr/schemas'
import type {
  CatalogEntry,
  CatalogPage,
  Game,
  PopularGame,
  PopularGames,
  RankingGame,
  SimilarGamesRanking,
  StoredGameDetails,
  StoredSimilarGame,
  SearchedGame,
  UpsertGameInput,
} from '@domain/entities/game.entity'

export interface SearchGamesInput {
  /** The player's text; empty, absent or only punctuation lists the Featured Games first, then by popularity. */
  readonly search?: string
  readonly limit: number
}

export interface FindPopularGamesInput {
  readonly limit: number
  /** The instant the Open Room window is measured from. */
  readonly now: Date
}

export interface FindCatalogPageInput {
  /** The player's text; empty, absent or only punctuation does not filter. */
  readonly search?: string
  /** The slug of a genre the Game has. */
  readonly genre?: string
  readonly platform?: Platform
  readonly squadSize?: GameSquadSize
  /** Keeps only the Games with at least one Open Squad. */
  readonly onlyWithOpenSquads: boolean
  /** Absent: search relevance with a usable text, `popular` without one. */
  readonly sort?: GamesCatalogSort
  readonly offset: number
  readonly limit: number
  /** The instant the Open Room window is measured from. */
  readonly now: Date
}

export interface FindGameBySlugInput {
  /** The exact lowercase slug to look up. */
  readonly slug: string
  /** The instant the Open Room window is measured from. */
  readonly now: Date
}

export interface FindListedSimilarGamesInput {
  /** The stored similar games of one Game. */
  readonly ids: readonly string[]
  /** The instant the Open Room window is measured from. */
  readonly now: Date
}

export interface IGameRepository {
  findById(id: string): Promise<Game | null>
  /** Every stored Game, Listed or not, as the Catalog Import compares it with a run. */
  findCatalogEntries(): Promise<CatalogEntry[]>
  /**
   * Listed Games only. With `search`: the term, the names and the aliases are
   * folded (no case, accents or punctuation); a Game matches when its text
   * contains the term or is similar to it: 1 to 2 characters never use
   * similarity, 3 to 4 need a `word_similarity` of 0.7, 5 or more need 0.5.
   * When a Listed Game has the term as its name or an alias, no similar one is
   * returned. Ranked exact name or alias, name prefix, contains, similarity only
   * (similarity and Popularity combined), then popularity, name and id. Without a term (absent, blank or only punctuation): featured rank
   * (unranked last), then popularity.
   */
  search(input: SearchGamesInput): Promise<SearchedGame[]>
  /**
   * Listed Games ranked by Open Squads descending, then featured rank,
   * popularity and name, with their Open Squad count and most used tags.
   */
  findPopular(input: FindPopularGamesInput): Promise<PopularGames>
  /**
   * A page of the Listed Games that pass every filter and match the text as
   * `search` matches it, with the total of them. Every order ends with name and
   * id, so walking the pages returns each Game once.
   */
  findCatalogPage(input: FindCatalogPageInput): Promise<CatalogPage>
  /**
   * The Listed Games sharing `slug` (sorted by popularity descending, then id
   * ascending), each with its Open Squad count and most used tags. Slugs are
   * not unique, so several Listed Games may match; the caller picks one.
   */
  findBySlug(input: FindGameBySlugInput): Promise<PopularGame[]>
  /** The Game's details; null until a Catalog Import has stored them. */
  findDetails(gameId: string): Promise<StoredGameDetails | null>
  /**
   * The Listed Games among `ids`, in no particular order, each with its Open
   * Squad count.
   */
  findListedSimilarGames(input: FindListedSimilarGamesInput): Promise<StoredSimilarGame[]>
  /**
   * Every Listed Game, in no particular order, with what the similar games
   * ranking reads. One without stored details has no modes and no perspectives.
   */
  findRankingGames(): Promise<RankingGame[]>
  /**
   * Replaces the stored similar games of each of these Games that has details.
   * Call it on the repository handed to `runInTransaction`: the writes go in
   * batches and only a transaction commits them together.
   */
  replaceSimilarGames(rankings: readonly SimilarGamesRanking[]): Promise<void>
  countListed(): Promise<number>
  /**
   * Inserts or updates an imported game by its IGDB id and replaces its details,
   * both or neither. Slugs are not unique.
   */
  upsertByIgdbId(input: UpsertGameInput): Promise<Game>
  /** Delists the listed imported games with these IGDB ids; returns how many changed. */
  delistByIgdbIds(igdbIds: readonly number[]): Promise<number>
  /** Relists the delisted imported games with these IGDB ids; returns how many changed. */
  relistByIgdbIds(igdbIds: readonly number[]): Promise<number>
  /**
   * Takes a transaction-scoped lock shared by every Catalog Import run. A run
   * waits for the previous one to commit before it reads the catalog, so two
   * concurrent runs cannot both pass the safety checks on a stale count. Call
   * it on the repository handed to `runInTransaction`, before reading.
   */
  acquireCatalogImportLock(): Promise<void>
  /**
   * Runs `work` inside one database transaction and hands it a repository bound
   * to that transaction, so every write commits together or rolls back together.
   * Call it on the root repository only.
   */
  runInTransaction<T>(work: (repository: IGameRepository) => Promise<T>): Promise<T>
}
