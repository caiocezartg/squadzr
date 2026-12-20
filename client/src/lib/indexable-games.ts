import { gamePagePath, type GamePagePath } from '@/i18n/public-paths'
import type { Game, PopularGame } from '@/types'
import { ownsGamePage } from './game-links'

/**
 * The Game Pages the sitemap lists, from the popular list the API ranked among Listed Games: one
 * path per game that owns its Game Page (see `ownsGamePage`), in the list's order. A game whose slug
 * another game owns, or whose slug is outside the contract, gives none; an older answer without the
 * ownership mark can still carry one slug twice, which gives a single path.
 */
export function indexableGamePagePaths(games: readonly PopularGame[]): GamePagePath[] {
  const paths = new Set<GamePagePath>()
  for (const entry of games) {
    if (ownsGamePage(entry)) paths.add(gamePagePath(entry.game.slug))
  }
  return [...paths]
}

/**
 * Whether a Game Page may be indexed: the game it shows, the one the slug lookup resolved, is in the
 * popular list and owns its page there, which is exactly when the sitemap lists that page. Without the
 * list (a failed read) no page can be confirmed popular, so none is indexable, as the sitemap then
 * lists no Game Page.
 */
export function isIndexableGame(
  game: Pick<Game, 'id'>,
  indexableGames: readonly PopularGame[] | null
): boolean {
  return indexableGames?.some((entry) => entry.game.id === game.id && ownsGamePage(entry)) ?? false
}
