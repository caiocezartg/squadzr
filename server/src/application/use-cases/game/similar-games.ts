import { GAME_SIMILAR_LIMIT, gameSlugParamSchema } from '@squadzr/schemas'
import type { Game, SimilarGame, SimilarGameCandidate } from '@domain/entities/game.entity'
import { byPopularityThenId } from './popularity-order'
import { createSimilarityScore, type SimilarityReference } from './similarity-score'

/** How many of the best scores an Open Squad can move up among. */
const SHORTLIST_SIZE = 10

/** A slug that passes the API's contract as it is; the contract trims, so a padded one does not. */
function canNameGamePage(slug: string): boolean {
  const parsed = gameSlugParamSchema.safeParse({ slug })
  return parsed.success && parsed.data.slug === slug
}

/** The ids of the games that own their slug among `listed`. */
function slugOwnerIds(listed: readonly SimilarGameCandidate[]): ReadonlySet<string> {
  const owners = new Map<string, SimilarGameCandidate>()
  for (const game of listed) {
    const owner = owners.get(game.slug)
    if (!owner || byPopularityThenId(game, owner) < 0) owners.set(game.slug, game)
  }

  return new Set([...owners.values()].map(({ id }) => id))
}

/**
 * The games a Game Page can link to as similar to `reference`: never itself, only
 * those that share a genre, own their slug and have one that can name a page.
 */
function linkableCandidates(
  reference: Pick<Game, 'id' | 'genres'>,
  listed: readonly SimilarGameCandidate[]
): SimilarGameCandidate[] {
  const genres = new Set(reference.genres.map(({ slug }) => slug))
  const owners = slugOwnerIds(listed)

  return listed.filter(
    (game) =>
      game.id !== reference.id &&
      game.genres.some(({ slug }) => genres.has(slug)) &&
      owners.has(game.id) &&
      canNameGamePage(game.slug)
  )
}

/** Best score first; ties go to the more popular, then the lowest id. */
function rankByScore(
  candidates: readonly SimilarGameCandidate[],
  score: (candidate: SimilarGameCandidate) => number
): SimilarGameCandidate[] {
  return candidates
    .map((game) => ({ game, score: score(game) }))
    .sort((left, right) => right.score - left.score || byPopularityThenId(left.game, right.game))
    .map(({ game }) => game)
}

/** Those with an Open Squad first; each group keeps its order. */
function openSquadsFirst(ranked: readonly SimilarGameCandidate[]): SimilarGameCandidate[] {
  return [...ranked].sort(
    (left, right) => Number(right.openSquadCount > 0) - Number(left.openSquadCount > 0)
  )
}

/**
 * The games a Game Page shows as similar: the best by score, where those with an
 * Open Squad move up but only among the 10 best, so none gets in for its Squad.
 *
 * @param listed every Listed Game, `reference` included.
 */
export function pickSimilarGames(
  reference: Pick<Game, 'id'> & SimilarityReference,
  listed: readonly SimilarGameCandidate[]
): SimilarGame[] {
  const score = createSimilarityScore(reference, listed)
  const shortlist = rankByScore(linkableCandidates(reference, listed), score).slice(
    0,
    SHORTLIST_SIZE
  )

  return openSquadsFirst(shortlist)
    .slice(0, GAME_SIMILAR_LIMIT)
    .map(({ name, slug, coverUrl }) => ({ name, slug, coverUrl }))
}
