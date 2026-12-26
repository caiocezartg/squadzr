import { and, eq, sql, type SQL } from 'drizzle-orm'
import { POPULARITY_SCORE_SCALE } from '@domain/services/popularity'
import { SEARCH_TEXT_SEPARATOR } from '@domain/services/search-text'
import type { Database } from '@infrastructure/database/drizzle'
import { games } from '@infrastructure/database/schema/games'

/**
 * The minimum `word_similarity` between a term of five letters or more and a Game's
 * search text for a typo-tolerant match. 0.5 accepts an incomplete term ("valorat")
 * and a wrong letter in a long word ("counetr"), not a transposition in a short one.
 */
const SEARCH_SIMILARITY_THRESHOLD = 0.5

/**
 * The stricter minimum for a term of three or four letters. With 0.5 such a term
 * matches every word that merely starts alike: `word_similarity('lol', 'lost ark')`
 * is 0.5, so "lol" would list Lost Ark next to League of Legends.
 */
const SHORT_TERM_SIMILARITY_THRESHOLD = 0.7

/** Shorter terms match by text only: with 1 or 2 letters similarity matches almost everything. */
const MIN_SIMILARITY_TERM_LENGTH = 3

const LONG_TERM_LENGTH = 5

/**
 * The `word_similarity` threshold for a normalized term, or `null` when the term
 * matches by text only. It counts characters, not UTF-16 units: a rare ideograph
 * outside the Basic Multilingual Plane (an astral character, such as 𠀀) is one letter.
 */
function similarityThresholdFor(term: string): number | null {
  const length = [...term].length
  if (length < MIN_SIMILARITY_TERM_LENGTH) return null
  return length < LONG_TERM_LENGTH ? SHORT_TERM_SIMILARITY_THRESHOLD : SEARCH_SIMILARITY_THRESHOLD
}

/**
 * How much the most popular Game gains over an unplayed one among those found only by
 * similarity: it counts as if it were this much closer to the term. The gain grows with the
 * square of Popularity, so it goes to the games many people play and barely moves the rest.
 * Both were chosen on the full catalog.
 */
const POPULARITY_WEIGHT = 0.3

/** The statements a search issues, on the root connection or on a transaction handle. */
export type SearchExecutor = Pick<Database, 'select' | 'execute'>

/** The search text holds the normalized term: the Game's name or one of its aliases contains it. */
function containsTerm(term: string): SQL {
  return sql`${games.searchText} LIKE ${`%${term}%`}`
}

/**
 * The condition a Game meets to answer a normalized `term`: its search text contains
 * the term or, with `withSimilarity`, a word of it is similar enough. `<%` reads
 * `pg_trgm.word_similarity_threshold`, which {@link runGameSearch} sets on the
 * connection. It does not look at `listed`: each search decides which Games it covers.
 */
export function gameSearchMatch(term: string, withSimilarity: boolean): SQL {
  const contains = containsTerm(term)
  return withSimilarity ? sql`(${contains} OR ${term} <% ${games.searchText})` : contains
}

/** The Game's folded name or one of its aliases is the term. */
function isExactMatch(term: string): SQL {
  return sql`(${term} = split_part(${games.searchText}, ${SEARCH_TEXT_SEPARATOR}, 1) OR ${term} = ANY(${games.aliases}))`
}

/** How the term matched: 0 an exact name or alias, 1 a prefix, 2 contained, 3 similarity only. */
function matchKind(term: string): SQL {
  return sql`CASE
        WHEN ${isExactMatch(term)} THEN 0
        WHEN starts_with(${games.searchText}, ${term}) THEN 1
        WHEN ${containsTerm(term)} THEN 2
        ELSE 3
      END`
}

/** Orders the Games found only by similarity by `score`, highest first; text matches tie. */
function bySimilarityOnly(term: string, score: SQL): SQL {
  return sql`CASE WHEN ${containsTerm(term)} THEN 0 ELSE ${score} END DESC`
}

function similarityTo(term: string): SQL {
  return sql`word_similarity(${term}, ${games.searchText})`
}

/** Ranks by match kind, then by similarity. */
export function gameSearchRelevance(term: string): SQL[] {
  return [matchKind(term), bySimilarityOnly(term, similarityTo(term))]
}

/**
 * The player's ordering: {@link gameSearchRelevance}, except that Popularity adds to the
 * similarity of the Games found only by similarity, so a typo does not put an unplayed
 * Game with a closer name above the one everybody plays.
 */
export function playerSearchRelevance(term: string): SQL[] {
  // From 0 to 1.
  const popularity = sql`(${games.popularity}::real / ${POPULARITY_SCORE_SCALE})`
  const score = sql`${similarityTo(term)} + ${POPULARITY_WEIGHT}::real * power(${popularity}, 2)`
  return [matchKind(term), bySimilarityOnly(term, score)]
}

async function hasExactListedGame(executor: SearchExecutor, term: string): Promise<boolean> {
  const rows = await executor
    .select({ id: games.id })
    .from(games)
    // The contained term is what the trigram index finds; the exact test narrows it.
    .where(and(eq(games.listed, true), containsTerm(term), isExactMatch(term)))
    .limit(1)

  return rows.length > 0
}

/**
 * Runs `work` with the match of a normalized `term`. A term long enough to be typo-tolerant
 * needs the similarity threshold set for the statements that follow, so `work` runs in a
 * transaction; a shorter term matches by text only and `work` runs on `db` directly.
 * `set_config(..., true)` is `SET LOCAL` with a bound value: the setting lasts for this
 * transaction only, so it never leaks into the next user of the pooled connection.
 */
export async function runGameSearch<T>(
  db: Database,
  term: string,
  work: (executor: SearchExecutor, withSimilarity: boolean) => Promise<T>
): Promise<T> {
  const threshold = similarityThresholdFor(term)
  if (threshold === null) return work(db, false)

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(threshold)}, true)`
    )
    return work(tx, true)
  })
}

/**
 * {@link runGameSearch} under the player's rule: when a Listed Game has the term as its name
 * or an alias, `keepsSimilar` is false and the Games that are only similar are left out.
 */
export async function runPlayerSearch<T>(
  db: Database,
  term: string,
  work: (executor: SearchExecutor, keepsSimilar: boolean) => Promise<T>
): Promise<T> {
  return runGameSearch(db, term, async (executor, withSimilarity) =>
    work(executor, withSimilarity && !(await hasExactListedGame(executor, term)))
  )
}
