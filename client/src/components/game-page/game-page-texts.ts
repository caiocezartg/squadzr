import type { createTranslator, Messages } from 'next-intl'
import { PLATFORM_LABELS } from '@squadzr/schemas'
import type { Locale } from '@/i18n/locales'
import { gamePagePath, localizedPath } from '@/i18n/public-paths'
import type { Game } from '@/types'

/** The `games` messages, as `useTranslations('games')` and `getTranslations('games')` give them. */
export type GamesTranslator = ReturnType<typeof createTranslator<Messages, 'games'>>

/** A list in the reader's language: "PC, PS5, and Xbox Series", "PC, PS5 e Xbox Series". */
export function formatList(items: readonly string[], locale: Locale): string {
  return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(items)
}

/**
 * The values the metadata messages fill in for a game, every one read from the catalog. A type alias
 * rather than an interface, so a translator takes it as its record of values.
 */
export type GameMessageValues = {
  readonly name: string
  /** The game's player count: "2–5 players", or "2 players" when it has one size. */
  readonly players: string
  readonly platforms: string
  readonly hasPlatforms: 'yes' | 'no'
}

/** The game's player count as the metadata states it. */
function playerCount(game: Pick<Game, 'minPlayers' | 'maxPlayers'>, t: GamesTranslator) {
  return game.minPlayers < game.maxPlayers
    ? t('players', { min: game.minPlayers, max: game.maxPlayers })
    : t('playersExact', { count: game.maxPlayers })
}

function platformLabels(game: Pick<Game, 'platforms'>): readonly string[] {
  return game.platforms.map((platform) => PLATFORM_LABELS[platform])
}

export function gameMessageValues(
  game: Game,
  locale: Locale,
  t: GamesTranslator
): GameMessageValues {
  return {
    name: game.name,
    players: playerCount(game, t),
    platforms: formatList(platformLabels(game), locale),
    hasPlatforms: game.platforms.length > 0 ? 'yes' : 'no',
  }
}

/**
 * The line under the game's name: who made it and where it runs. It says what the catalog knows, and is
 * `null` when that is neither.
 */
export function gameByline(
  game: Pick<Game, 'platforms'>,
  developers: readonly string[],
  locale: Locale,
  t: GamesTranslator
): string | null {
  const studios = formatList(developers, locale)
  const platforms = formatList(platformLabels(game), locale)

  if (studios && platforms) return t('byline.both', { studios, platforms })
  if (studios) return t('byline.studios', { studios })
  if (platforms) return t('byline.platforms', { platforms })
  return null
}

/** One step of a Game Page's trail, with the path its link opens. */
export interface GamePageCrumb {
  readonly name: string
  readonly href: string
}

/**
 * A Game Page's trail in `locale`: Squadzr (the landing), Games (the landing's games section; there
 * is no games index) and the game, each in the page's language, for its `BreadcrumbList`.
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
