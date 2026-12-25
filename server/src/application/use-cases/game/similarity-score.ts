import type { Game, GameDetails, GameGenre } from '@domain/entities/game.entity'
import { POPULARITY_SCORE_SCALE } from '@domain/services/popularity'

/** The values two Games can share. */
export interface SimilarityTraits extends Pick<GameDetails, 'gameModes' | 'perspectives'> {
  readonly genres: readonly GameGenre[]
}

/** The Game others are scored against. */
export type SimilarityReference = SimilarityTraits & Pick<GameDetails, 'similarIgdbIds'>

export type ScoredTraits = SimilarityTraits & Pick<Game, 'igdbId' | 'popularity'>

const SIGNAL_WEIGHTS = {
  genres: 3,
  perspectives: 1,
  gameModes: 1,
  sourceList: 1,
  popularity: 3,
} as const

type ValueSignal = keyof SimilarityTraits

/** How many listed games there are and how many of them have each value. */
export interface ValueTally {
  add(game: SimilarityTraits): void
  readonly games: number
  readonly having: Readonly<Record<ValueSignal, ReadonlyMap<string, number>>>
}

/** A candidate as the score reads it, prepared once for every reference. */
export interface PreparedCandidate {
  readonly igdbId: number | null
  /** Popularity, 0 to 1. */
  readonly popularity: number
  /** Which distinct set of values it has, for each signal. */
  readonly genres: number
  readonly perspectives: number
  readonly gameModes: number
}

export interface ReferenceScore {
  /**
   * How similar a candidate is to the reference: the weighted sum of what they
   * share, of the source naming it and of its popularity.
   */
  of(candidate: PreparedCandidate): number
  /**
   * The most that any candidate with these genres and no more popular than this
   * one can score, the source not naming it.
   */
  ceiling(candidate: PreparedCandidate): number
}

export interface SimilarityScorer {
  prepare(game: ScoredTraits): PreparedCandidate
  scoreAgainst(reference: SimilarityReference): ReferenceScore
}

const slugsOf = (game: SimilarityTraits, signal: ValueSignal) =>
  new Set(game[signal].map(({ slug }) => slug))

/** Counts the listed games one at a time, so a caller can pause between them. */
export function createValueTally(): ValueTally {
  const having = {
    genres: new Map<string, number>(),
    perspectives: new Map<string, number>(),
    gameModes: new Map<string, number>(),
  }
  let games = 0

  return {
    add(game) {
      games += 1
      for (const signal of ['genres', 'perspectives', 'gameModes'] as const) {
        const counts = having[signal]
        for (const slug of slugsOf(game, signal)) counts.set(slug, (counts.get(slug) ?? 0) + 1)
      }
    },
    get games() {
      return games
    },
    having,
  }
}

/** The rarer a value among the listed games, the more sharing it says: `ln(listed / having it)`. */
function valueWeights(tally: ValueTally, signal: ValueSignal): ReadonlyMap<string, number> {
  return new Map(
    [...tally.having[signal]].map(([slug, count]) => [slug, Math.log(tally.games / count)])
  )
}

/**
 * The weight of the values both sets have over the weight of those either has,
 * 0 to 1. A set holds indexes into `weights`, both in ascending order, so the
 * smallest is added first and the same values give the same sum.
 */
function weightedOverlap(
  left: readonly number[],
  right: readonly number[],
  weights: readonly number[]
): number {
  let both = 0
  let either = 0
  for (let l = 0, r = 0; l < left.length || r < right.length; ) {
    const fromLeft = left[l] ?? Infinity
    const fromRight = right[r] ?? Infinity
    const weight = weights[Math.min(fromLeft, fromRight)] ?? 0

    either += weight
    if (fromLeft === fromRight) both += weight
    if (fromLeft <= fromRight) l += 1
    if (fromRight <= fromLeft) r += 1
  }

  return either === 0 ? 0 : both / either
}

/**
 * One signal of the listed games: the value weights and every distinct set of
 * values, kept once however many games have it.
 */
function prepareSignal(tally: ValueTally, signal: ValueSignal) {
  const ascending = [...valueWeights(tally, signal)].sort((left, right) => left[1] - right[1])
  const indexBySlug = new Map(ascending.map(([slug], index) => [slug, index]))
  const weights = ascending.map(([, weight]) => weight)
  const sets: (readonly number[])[] = []
  const setIds = new Map<string, number>()

  /** A value no listed game has weighs nothing, so it is left out. */
  const valuesOf = (game: SimilarityTraits) =>
    [...slugsOf(game, signal)]
      .flatMap((slug) => indexBySlug.get(slug) ?? [])
      .sort((left, right) => left - right)

  return {
    setOf(game: SimilarityTraits): number {
      const values = valuesOf(game)
      const key = values.join()
      let id = setIds.get(key)
      if (id === undefined) {
        id = sets.push(values) - 1
        setIds.set(key, id)
      }
      return id
    },
    /** The overlap of `reference` with a set, computed once per set. */
    overlapWith(reference: SimilarityTraits): (set: number) => number {
      const own = valuesOf(reference)
      const overlaps = new Array<number | undefined>(sets.length)

      return (set) => (overlaps[set] ??= weightedOverlap(own, sets[set] ?? [], weights))
    },
  }
}

/**
 * Prepares the similarity score over the listed games, so ranking each of them
 * against the others repeats no work.
 *
 * @param tally of every Listed Game, the ones the value weights are counted over.
 */
export function createSimilarityScorer(tally: ValueTally): SimilarityScorer {
  const genres = prepareSignal(tally, 'genres')
  const perspectives = prepareSignal(tally, 'perspectives')
  const gameModes = prepareSignal(tally, 'gameModes')

  return {
    prepare: (game) => ({
      igdbId: game.igdbId,
      popularity: game.popularity / POPULARITY_SCORE_SCALE,
      genres: genres.setOf(game),
      perspectives: perspectives.setOf(game),
      gameModes: gameModes.setOf(game),
    }),
    scoreAgainst: (reference) => {
      const genreOverlap = genres.overlapWith(reference)
      const perspectiveOverlap = perspectives.overlapWith(reference)
      const gameModeOverlap = gameModes.overlapWith(reference)
      const sourceList = new Set(reference.similarIgdbIds)

      /** The one sum, so the ceiling adds its terms in the order a score does. */
      const sum = (
        genresShare: number,
        perspectivesShare: number,
        gameModesShare: number,
        namedBySource: boolean,
        popularity: number
      ) =>
        SIGNAL_WEIGHTS.genres * genresShare +
        SIGNAL_WEIGHTS.perspectives * perspectivesShare +
        SIGNAL_WEIGHTS.gameModes * gameModesShare +
        SIGNAL_WEIGHTS.sourceList * Number(namedBySource) +
        SIGNAL_WEIGHTS.popularity * popularity

      return {
        of: (candidate) =>
          sum(
            genreOverlap(candidate.genres),
            perspectiveOverlap(candidate.perspectives),
            gameModeOverlap(candidate.gameModes),
            candidate.igdbId !== null && sourceList.has(candidate.igdbId),
            candidate.popularity
          ),
        // An overlap is never above 1.
        ceiling: (candidate) =>
          sum(genreOverlap(candidate.genres), 1, 1, false, candidate.popularity),
      }
    },
  }
}
