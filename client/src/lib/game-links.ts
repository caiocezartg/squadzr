import type { Locale } from '@/i18n/locales'
import { gamePagePath, isGamePageSlug, localizedPath } from '@/i18n/public-paths'
import type { Game } from '@/types'

/** The Squad Board filtered by the game's name. */
export function gameSquadsHref(name: string): string {
  return `/squads?search=${encodeURIComponent(name)}`
}

/** Where a link to a game leads: its Game Page or, without one, its Squads on the board. */
export type GameLink =
  | { readonly kind: 'page'; readonly href: string }
  | { readonly kind: 'squads'; readonly href: string }

/**
 * The link to a game from a public page in `locale`: its Game Page in that language when its slug can
 * name one, else the board filtered by its name, since a slug outside the contract has no page.
 */
export function gameLink(game: Pick<Game, 'slug' | 'name'>, locale: Locale): GameLink {
  if (isGamePageSlug(game.slug)) {
    return { kind: 'page', href: localizedPath(gamePagePath(game.slug), locale) }
  }
  return { kind: 'squads', href: gameSquadsHref(game.name) }
}
