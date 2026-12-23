import { GAME_SIMILAR_LIMIT, gameSlugParamSchema } from '@squadzr/schemas'
import type { PopularGame, SimilarGame } from '@domain/entities/game.entity'

/** A slug that passes the API's contract as it is; the contract trims, so a padded one does not. */
function canNameGamePage(slug: string): boolean {
  const parsed = gameSlugParamSchema.safeParse({ slug })
  return parsed.success && parsed.data.slug === slug
}

/**
 * Turns the source's similar ids into the games a Game Page can link to: Listed
 * Games that own their slug, never the Game itself. Those with an Open Squad come
 * first, and each group keeps the source's order.
 *
 * @param found the Listed Games behind `igdbIds`, in any order.
 */
export function pickSimilarGames(
  gameId: string,
  igdbIds: readonly number[],
  found: readonly PopularGame[]
): SimilarGame[] {
  const byIgdbId = new Map(found.map((entry) => [entry.game.igdbId, entry]))

  return igdbIds
    .flatMap((igdbId) => byIgdbId.get(igdbId) ?? [])
    .filter(
      ({ game, isCanonicalForSlug }) =>
        game.id !== gameId &&
        game.listed &&
        isCanonicalForSlug === true &&
        canNameGamePage(game.slug)
    )
    .sort((left, right) => Number(right.openSquadCount > 0) - Number(left.openSquadCount > 0))
    .slice(0, GAME_SIMILAR_LIMIT)
    .map(({ game }) => ({ name: game.name, slug: game.slug, coverUrl: game.coverUrl }))
}
