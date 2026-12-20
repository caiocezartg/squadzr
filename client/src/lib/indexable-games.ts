import { gamePagePath, isGamePageSlug, type GamePagePath } from '@/i18n/public-paths'
import type { Game, PopularGame } from '@/types'

/**
 * The Game Pages the sitemap lists, from the popular list the API ranked among Listed Games: one
 * path per slug that can name a Game Page, in the list's order. Slugs are not unique in the catalog,
 * so two entries that share one give a single path; a slug outside the contract gives none.
 */
export function indexableGamePagePaths(games: readonly PopularGame[]): GamePagePath[] {
  const paths = new Set<GamePagePath>()
  for (const { game } of games) {
    if (isGamePageSlug(game.slug)) paths.add(gamePagePath(game.slug))
  }
  return [...paths]
}

/**
 * Whether a Game Page may be indexed: the game it shows, the one the slug lookup resolved, is in the
 * popular list. Without the list (a failed read) no page can be confirmed popular, so none is
 * indexable, as the sitemap then lists no Game Page.
 */
export function isIndexableGame(
  game: Pick<Game, 'id'>,
  indexableGames: readonly PopularGame[] | null
): boolean {
  return indexableGames?.some((entry) => entry.game.id === game.id) ?? false
}
