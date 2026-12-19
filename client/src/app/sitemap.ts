import type { MetadataRoute } from 'next'
import { localeSchema } from '@/i18n/locales'
import { PUBLIC_PAGE_PATHS } from '@/i18n/public-paths'
import { publicPageLanguages, publicPageUrl } from '@/lib/site-metadata'

/**
 * Every public page in both languages, each entry with the `hreflang` alternates its page declares.
 * Later tickets add their public pages to `PUBLIC_PAGE_PATHS`; the app, Lobbies, `/admin` and query
 * URLs never appear.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGE_PATHS.flatMap((path) =>
    localeSchema.options.map((locale) => ({
      url: publicPageUrl(path, locale),
      alternates: { languages: publicPageLanguages(path) },
    }))
  )
}
