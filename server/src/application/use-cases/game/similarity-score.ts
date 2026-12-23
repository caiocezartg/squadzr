import type { Game, GameDetails, GameGenre } from '@domain/entities/game.entity'
import { POPULARITY_SCORE_SCALE } from './popularity-score'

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
  popularity: 2,
} as const

type ValueSignal = keyof SimilarityTraits

/** How much each value counts, by its slug. */
type ValueWeights = ReadonlyMap<string, number>

const slugsOf = (game: SimilarityTraits, signal: ValueSignal) =>
  new Set(game[signal].map(({ slug }) => slug))

/** The rarer a value among the listed games, the more sharing it says: `ln(listed / having it)`. */
function valueWeights(listed: readonly SimilarityTraits[], signal: ValueSignal): ValueWeights {
  const having = new Map<string, number>()
  for (const game of listed) {
    for (const slug of slugsOf(game, signal)) having.set(slug, (having.get(slug) ?? 0) + 1)
  }

  return new Map([...having].map(([slug, count]) => [slug, Math.log(listed.length / count)]))
}

/** Adds the smallest first, so the same weights give the same sum in any order. */
function totalWeight(slugs: readonly string[], weights: ValueWeights): number {
  return slugs
    .map((slug) => weights.get(slug) ?? 0)
    .sort((left, right) => left - right)
    .reduce((total, weight) => total + weight, 0)
}

/** The weight of the values both have over the weight of those either has, 0 to 1. */
function weightedOverlap(
  left: ReadonlySet<string>,
  right: ReadonlySet<string>,
  weights: ValueWeights
): number {
  const either = totalWeight([...new Set([...left, ...right])], weights)
  if (either === 0) return 0

  const both = totalWeight(
    [...left].filter((slug) => right.has(slug)),
    weights
  )
  return both / either
}

/** Prepares one signal of the reference, so each candidate only adds its own values. */
function overlapWith(
  reference: SimilarityTraits,
  listed: readonly SimilarityTraits[],
  signal: ValueSignal
): (candidate: SimilarityTraits) => number {
  const own = slugsOf(reference, signal)
  const weights = valueWeights(listed, signal)

  return (candidate) => weightedOverlap(own, slugsOf(candidate, signal), weights)
}

/**
 * How similar a candidate is to `reference`: the weighted sum of what they share,
 * of the source naming it and of its popularity.
 *
 * @param listed every Listed Game, the ones the value weights are counted over.
 */
export function createSimilarityScore(
  reference: SimilarityReference,
  listed: readonly SimilarityTraits[]
): (candidate: ScoredTraits) => number {
  const genres = overlapWith(reference, listed, 'genres')
  const perspectives = overlapWith(reference, listed, 'perspectives')
  const gameModes = overlapWith(reference, listed, 'gameModes')
  const sourceList = new Set(reference.similarIgdbIds)

  return (candidate) => {
    const namedBySource = candidate.igdbId !== null && sourceList.has(candidate.igdbId)

    return (
      SIGNAL_WEIGHTS.genres * genres(candidate) +
      SIGNAL_WEIGHTS.perspectives * perspectives(candidate) +
      SIGNAL_WEIGHTS.gameModes * gameModes(candidate) +
      SIGNAL_WEIGHTS.sourceList * Number(namedBySource) +
      SIGNAL_WEIGHTS.popularity * (candidate.popularity / POPULARITY_SCORE_SCALE)
    )
  }
}
