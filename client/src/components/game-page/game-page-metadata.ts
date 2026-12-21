import 'server-only'
import type { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/locales'
import { gamePagePath } from '@/i18n/public-paths'
import { isIndexableGame } from '@/lib/indexable-games'
import { loadIndexableGames } from '@/lib/server/games'
import { publicPageMetadata } from '@/lib/site-metadata'
import type { PopularGame } from '@/types'
import { gameMessageValues } from './game-page-texts'

/** A Listed Game outside the popular list: out of the index, its links still followed. */
const NOINDEX_ROBOTS: Metadata['robots'] = { index: false, follow: true }

export interface GamePageMetadataInput {
  /** The game's slug, which passed `isGamePageSlug`. */
  readonly slug: string
  /** The language of the render, which the URL's prefix decided. */
  readonly locale: Locale
  readonly title: string
  readonly description: string
  /** Whether the page may be indexed: its game is in the popular list. */
  readonly indexable: boolean
}

/**
 * A Game Page's metadata in one language: the public page's title (the root template adds the app
 * name), description, self canonical, `hreflang` alternates and default preview image, with
 * `noindex, follow` when the page is not indexable.
 */
export function gamePageMetadata({
  slug,
  locale,
  title,
  description,
  indexable,
}: GamePageMetadataInput): Metadata {
  return publicPageMetadata({
    path: gamePagePath(slug),
    locale,
    title,
    description,
    robots: indexable ? undefined : NOINDEX_ROBOTS,
  })
}

/**
 * The metadata of the Game Page showing `entry`, in the language of the request: its title and
 * description from the `games` messages and the game's facts, indexable when the game is popular.
 */
export async function loadGamePageMetadata(entry: PopularGame): Promise<Metadata> {
  const [locale, t, indexableGames] = await Promise.all([
    getLocale(),
    getTranslations('games'),
    loadIndexableGames(),
  ])
  const values = gameMessageValues(entry.game, locale, t)

  return gamePageMetadata({
    slug: entry.game.slug,
    locale,
    title: t('meta.title', { name: entry.game.name }),
    description: t('meta.description', values),
    indexable: isIndexableGame(entry.game, indexableGames),
  })
}
