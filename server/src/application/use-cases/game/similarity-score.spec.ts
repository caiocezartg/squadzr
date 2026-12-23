import { describe, expect, it } from 'vitest'
import type { GameFacet } from '@domain/entities/game.entity'
import {
  createSimilarityScore,
  type ScoredTraits,
  type SimilarityReference,
  type SimilarityTraits,
} from './similarity-score'

const facet = (slug: string): GameFacet => ({ slug, name: slug })

function traits(genres: string[], gameModes: string[] = [], perspectives: string[] = []) {
  return {
    genres: genres.map(facet),
    gameModes: gameModes.map(facet),
    perspectives: perspectives.map(facet),
  }
}

function reference(
  own: SimilarityTraits,
  similarIgdbIds: readonly number[] = []
): SimilarityReference {
  return { ...own, similarIgdbIds }
}

function candidate(
  own: SimilarityTraits,
  overrides: Partial<Pick<ScoredTraits, 'igdbId' | 'popularity'>> = {}
): ScoredTraits {
  return { ...own, igdbId: 1, popularity: 0, ...overrides }
}

/** Listed games that only make the other values rarer than theirs. */
const others = (count: number, own: SimilarityTraits) => Array.from({ length: count }, () => own)

describe('createSimilarityScore', () => {
  it('adds genres 3, perspectives 1, game modes 1, the IGDB list 1 and popularity 2', () => {
    const own = traits(['shooter'], ['multiplayer'], ['first-person'])
    const score = createSimilarityScore(reference(own, [7]), [own, ...others(3, traits(['sport']))])

    expect(score(candidate(own, { igdbId: 7, popularity: 10_000 }))).toBeCloseTo(8)
  })

  it.each([
    ['genres', traits(['shooter']), 3],
    ['perspectives', traits([], [], ['first-person']), 1],
    ['game modes', traits([], ['multiplayer']), 1],
  ])('weighs shared %s', (_signal, shared, weight) => {
    const score = createSimilarityScore(reference(shared), [shared, ...others(3, traits([]))])

    expect(score(candidate(shared))).toBeCloseTo(weight)
  })

  it('takes the weight both games have over the weight either has', () => {
    // Of 4 listed games, 2 have `shooter` and 1 has `tactical`.
    const own = traits(['shooter', 'tactical'])
    const listed = [own, traits(['shooter']), traits(['sport']), traits(['sport'])]
    const score = createSimilarityScore(reference(own), listed)

    const [shooter, tactical] = [Math.log(4 / 2), Math.log(4 / 1)]
    expect(score(candidate(traits(['shooter'])))).toBeCloseTo((3 * shooter) / (shooter + tactical))
  })

  it('scores a rare shared genre above a common one', () => {
    const own = traits(['shooter', 'moba'])
    const listed = [own, ...others(8, traits(['shooter'])), traits(['moba'])]
    const score = createSimilarityScore(reference(own), listed)

    expect(score(candidate(traits(['moba'])))).toBeGreaterThan(
      score(candidate(traits(['shooter'])))
    )
  })

  it('lets popularity decide between equal overlaps', () => {
    const own = traits(['shooter'])
    const score = createSimilarityScore(reference(own), [own, traits(['sport'])])

    expect(score(candidate(own, { popularity: 9_000 }))).toBeGreaterThan(
      score(candidate(own, { popularity: 1_000 }))
    )
  })

  it('adds one point for a game IGDB lists as similar', () => {
    const own = traits(['shooter'])
    const score = createSimilarityScore(reference(own, [42]), [own, traits(['sport'])])

    const listed = score(candidate(own, { igdbId: 42 }))

    expect(listed - score(candidate(own, { igdbId: 43 }))).toBeCloseTo(1)
    expect(listed - score(candidate(own, { igdbId: null }))).toBeCloseTo(1)
  })

  it('scores a game without details by its genres and popularity', () => {
    const own = traits(['shooter'], ['multiplayer'], ['first-person'])
    const score = createSimilarityScore(reference(own), [own, traits(['sport'])])

    expect(score(candidate(traits(['shooter']), { popularity: 5_000 }))).toBeCloseTo(3 + 1)
  })

  it('gives nothing for a signal neither game has a value for', () => {
    const own = traits(['shooter'])
    const score = createSimilarityScore(reference(own), [own, traits(['sport'])])

    expect(score(candidate(own))).toBeCloseTo(3)
  })

  it('gives nothing, not NaN, for values every listed game has', () => {
    const own = traits(['shooter'], ['multiplayer'])
    const score = createSimilarityScore(reference(own), [own, own])

    expect(score(candidate(own))).toBe(0)
  })

  it('scores the same values the same whatever order they are stored in', () => {
    const own = traits(['a', 'b', 'c'])
    const listed = [own, ...others(2, traits(['a'])), ...others(4, traits(['b'])), traits(['d'])]
    const score = createSimilarityScore(reference(own), listed)

    expect(score(candidate(traits(['c', 'b', 'a'])))).toBe(
      score(candidate(traits(['a', 'b', 'c'])))
    )
  })
})
