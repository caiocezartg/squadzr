import type { MetadataRoute } from 'next'
import { connection } from 'next/server'
import { localeSchema } from '@squadzr/schemas'
import { PUBLIC_PAGE_PATHS, type PublicPagePath } from '@/i18n/public-paths'
import { indexableGamePagePaths } from '@/lib/indexable-games'
import { loadIndexableGames } from '@/lib/server/games'
import { publicPageLanguages, publicPageUrl } from '@/lib/site-metadata'

function sitemapEntries(path: PublicPagePath): MetadataRoute.Sitemap {
  return localeSchema.options.map((locale) => ({
    url: publicPageUrl(path, locale),
    alternates: { languages: publicPageLanguages(path) },
  }))
}

/**
 * Every public page in both languages, each entry with the `hreflang` alternates its page declares:
 * the fixed pages, then the Game Pages of the popular games, the indexable ones. When the popular read
 * fails, the sitemap lists the fixed pages alone (the read logs the failure). The app, Lobbies,
 * `/admin` and query URLs never appear.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // The sitemap renders per request, so the build, when the games API is not running, never freezes
  // one without its games.
  await connection()
  const games = await loadIndexableGames()
  const paths: readonly PublicPagePath[] = [
    ...PUBLIC_PAGE_PATHS,
    ...(games ? indexableGamePagePaths(games) : []),
  ]

  return paths.flatMap(sitemapEntries)
}
