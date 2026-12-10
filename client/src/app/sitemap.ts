import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site-metadata'

/** Public routes included in the sitemap. Later tickets add new public routes and locales here. */
const PUBLIC_SITEMAP_PATHS = ['/', '/privacy', '/terms'] as const

function absoluteUrl(path: string): string {
  return path === '/' ? SITE_URL : `${SITE_URL}${path}`
}

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_SITEMAP_PATHS.map((path) => ({
    url: absoluteUrl(path),
  }))
}
