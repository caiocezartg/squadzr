import type { createTranslator, Messages } from 'next-intl'
import { PLATFORM_LABELS } from '@squadzr/schemas'
import type { Locale } from '@/i18n/locales'
import { gamePagePath, localizedPath } from '@/i18n/public-paths'
import { defaultPlayers, PLAYER_LIMITS } from '@/lib/squad-size'
import type { Game } from '@/types'

/** The `games` messages, as `useTranslations('games')` and `getTranslations('games')` give them. */
export type GamesTranslator = ReturnType<typeof createTranslator<Messages, 'games'>>

/** A name long enough that the page sets it a size smaller wherever it stands as a title. */
export function isLongGameName(name: string): boolean {
  return name.length > 26
}

/** A list in the reader's language: "PC, PS5, and Xbox Series", "PC, PS5 e Xbox Series". */
export function formatList(items: readonly string[], locale: Locale): string {
  return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(items)
}

/**
 * The values the `games` messages fill in for a game, every one read from the catalog or the rules.
 * A type alias rather than an interface, so a translator takes it as its record of values.
 */
export type GameMessageValues = {
  readonly name: string
  /** The game's player count: "2–5 players", or "2 players" when it has one size. */
  readonly players: string
  readonly platforms: string
  readonly hasPlatforms: 'yes' | 'no'
  /** The genres as IGDB names them, in English in both languages. */
  readonly genres: string
  readonly hasGenres: 'yes' | 'no'
  /** The size a new Squad of the game has by default, its host included, as the create form fills it in. */
  readonly slots: number
  /** The sizes a host can pick, from the Squad contract. */
  readonly min: number
  readonly max: number
}

/** The game's player count as the page states it. */
export function playerCount(game: Pick<Game, 'minPlayers' | 'maxPlayers'>, t: GamesTranslator) {
  return game.minPlayers < game.maxPlayers
    ? t('players', { min: game.minPlayers, max: game.maxPlayers })
    : t('playersExact', { count: game.maxPlayers })
}

export function gameMessageValues(
  game: Game,
  locale: Locale,
  t: GamesTranslator
): GameMessageValues {
  return {
    name: game.name,
    players: playerCount(game, t),
    platforms: formatList(
      game.platforms.map((platform) => PLATFORM_LABELS[platform]),
      locale
    ),
    hasPlatforms: game.platforms.length > 0 ? 'yes' : 'no',
    genres: formatList(
      game.genres.map((genre) => genre.name),
      locale
    ),
    hasGenres: game.genres.length > 0 ? 'yes' : 'no',
    slots: defaultPlayers(game),
    min: PLAYER_LIMITS.min,
    max: PLAYER_LIMITS.max,
  }
}

/** One step of a Game Page's trail, with the path its link opens. */
export interface GamePageCrumb {
  readonly name: string
  readonly href: string
}

/**
 * A Game Page's trail in `locale`: Squadzr (the landing), Games (the landing's games section; there
 * is no games index) and the game, each in the page's language. The visible trail and the
 * `BreadcrumbList` read the same steps.
 */
export function gamePageBreadcrumbs(
  game: Pick<Game, 'name' | 'slug'>,
  locale: Locale,
  t: GamesTranslator
): readonly GamePageCrumb[] {
  const landing = localizedPath('/', locale)
  return [
    { name: t('breadcrumb.home'), href: landing },
    { name: t('breadcrumb.games'), href: `${landing}#jogos` },
    { name: game.name, href: localizedPath(gamePagePath(game.slug), locale) },
  ]
}
