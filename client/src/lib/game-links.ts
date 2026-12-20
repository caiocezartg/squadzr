import type { Locale } from '@/i18n/locales'
import { gamePagePath, isGamePageSlug, localizedPath } from '@/i18n/public-paths'
import type { PopularGame } from '@/types'

/** The Squad Board filtered by the game's name. */
export function gameSquadsHref(name: string): string {
  return `/squads?search=${encodeURIComponent(name)}`
}

/** A popular entry, as far as the Game Page rule reads it. */
export type GamePageCandidate = Pick<PopularGame, 'game' | 'isCanonicalForSlug'>

/**
 * Whether a popular entry's game is the one its Game Page shows. Its slug must pass the API's slug
 * contract as it is, and no other Listed game may own that slug: slugs are not unique, the slug
 * lookup resolves a shared one to a single game, and the popular list marks every other game that
 * carries it with `isCanonicalForSlug: false`. An answer from an older API without the mark counts as
 * the owner. The landing's links, the sitemap and the pages' indexing all follow this one rule.
 */
export function ownsGamePage({ game, isCanonicalForSlug }: GamePageCandidate): boolean {
  return isGamePageSlug(game.slug) && isCanonicalForSlug !== false
}

/** Where a link to a game leads: its Game Page or, without one, its Squads on the board. */
export type GameLink =
  | { readonly kind: 'page'; readonly href: string }
  | { readonly kind: 'squads'; readonly href: string }

/**
 * The link to a popular game from a public page in `locale`: its Game Page in that language when the
 * game owns it, else the board filtered by its name, so a link never opens another game's page.
 */
export function gameLink(entry: GamePageCandidate, locale: Locale): GameLink {
  const { game } = entry
  if (ownsGamePage(entry)) {
    return { kind: 'page', href: localizedPath(gamePagePath(game.slug), locale) }
  }
  return { kind: 'squads', href: gameSquadsHref(game.name) }
}
