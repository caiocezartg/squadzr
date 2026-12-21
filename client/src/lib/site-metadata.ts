import type { Metadata } from 'next'
import type { Locale } from '@/i18n/locales'
import { localizedPath, type PublicPagePath } from '@/i18n/public-paths'
import en from '@/locales/en.json'
import ptBR from '@/locales/pt-BR.json'

/** The production origin. Every relative URL in the metadata, the preview image's included, resolves against it. */
export const SITE_URL = 'https://squadzr.app'

export const SITE_NAME = 'Squadzr'

/** The `seo` texts of each locale file. Both files define the same keys (src/i18n/messages.spec.ts). */
const SEO_MESSAGES: Record<Locale, typeof en.seo> = { en: en.seo, 'pt-BR': ptBR.seo }

/** The landing's title in `locale`, which is also every link preview's default title. */
export function siteTitle(locale: Locale): string {
  return SEO_MESSAGES[locale].title
}

/** What Squadzr is, in `locale`: the landing's description and every link preview's default one. */
export function siteDescription(locale: Locale): string {
  return SEO_MESSAGES[locale].description
}

/** The `og:locale` of a page in `locale`: `en_US`, `pt_BR`. */
export function openGraphLocale(locale: Locale): string {
  return SEO_MESSAGES[locale].openGraphLocale
}

/**
 * An absolute URL on the production origin. The root reads `https://squadzr.app`, as Next writes it in
 * the canonical, so the canonical, the `hreflang` links, the sitemap and the JSON-LD name one URL.
 */
export function absoluteUrl(path: string): string {
  return path === '/' ? SITE_URL : `${SITE_URL}${path}`
}

/** A public page's absolute URL in `locale`. */
export function publicPageUrl(path: PublicPagePath, locale: Locale): string {
  return absoluteUrl(localizedPath(path, locale))
}

/** A public page's `hreflang` alternates: one URL per language, and English for any other. */
export function publicPageLanguages(
  path: PublicPagePath
): Record<'en' | 'pt-BR' | 'x-default', string> {
  return {
    en: publicPageUrl(path, 'en'),
    'pt-BR': publicPageUrl(path, 'pt-BR'),
    'x-default': publicPageUrl(path, 'en'),
  }
}

/**
 * The branded 1200×630 preview, a static file rendered once from `client/og/landing-preview.html`. It uses
 * the full width of the wide card Discord, X and WhatsApp show: the text on the left, the landing's tilted
 * wall of game covers on the right. The image's text is English, and so is its alt.
 */
export const SITE_PREVIEW_IMAGE = {
  url: '/og-landing.png',
  width: 1200,
  height: 630,
  alt: 'Squadzr: Build your squad. Play tonight. Full teams for LoL, CS, Valorant, Dota and more.',
  type: 'image/png',
}

/** The Open Graph fields every page shares: a page that sets its own `openGraph` spreads these in. */
export const SITE_OPEN_GRAPH = { siteName: SITE_NAME, type: 'website' } as const

/**
 * The link preview of any page without its own, in `locale`: the landing's title, description and
 * image. A page that sets `openGraph` or `twitter` replaces the whole object, so it builds on these
 * rather than merging.
 */
export function defaultPreview(locale: Locale) {
  const title = siteTitle(locale)
  const description = siteDescription(locale)

  return {
    description,
    openGraph: { ...SITE_OPEN_GRAPH, title, description, images: [SITE_PREVIEW_IMAGE] },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [SITE_PREVIEW_IMAGE],
    },
  } satisfies Metadata
}

export interface PublicPageMetadataInput {
  readonly path: PublicPagePath
  /** The language of the render, which the URL's prefix decided. */
  readonly locale: Locale
  /** The page's own title: the root template adds the app name to it, unless it is absolute. */
  readonly title: string | { readonly absolute: string }
  readonly description: string
  /** Search engines index a public page unless it says otherwise here. */
  readonly robots?: Metadata['robots']
}

/**
 * The metadata of a public page in one language: its title and description, a self canonical, the
 * `hreflang` alternates of both languages, and the link preview in the same language. Only public
 * pages declare `og:url`: a page that inherits the default preview must not claim the landing's
 * address, which Facebook and LinkedIn read as the canonical one.
 */
export function publicPageMetadata({
  path,
  locale,
  title,
  description,
  robots,
}: PublicPageMetadataInput): Metadata {
  const url = publicPageUrl(path, locale)
  const previewTitle = typeof title === 'string' ? title : title.absolute

  return {
    title,
    description,
    ...(robots === undefined ? {} : { robots }),
    alternates: { canonical: url, languages: publicPageLanguages(path) },
    openGraph: {
      ...SITE_OPEN_GRAPH,
      title: previewTitle,
      description,
      url,
      locale: openGraphLocale(locale),
      images: [SITE_PREVIEW_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: previewTitle,
      description,
      images: [SITE_PREVIEW_IMAGE],
    },
  }
}

/** The landing's metadata in `locale`. Its absolute title keeps the root template from doubling the app name. */
export function landingMetadata(locale: Locale): Metadata {
  return publicPageMetadata({
    path: '/',
    locale,
    title: { absolute: siteTitle(locale) },
    description: siteDescription(locale),
  })
}

/**
 * The Squad Board's metadata. The root template adds the app name to the title, and the canonical
 * drops query variants such as `?search=` and `?create=1`.
 */
export const SQUADS_METADATA = {
  title: 'Squads',
  alternates: { canonical: '/squads' },
} satisfies Metadata

/** The root layout's metadata in `locale`: the base URL, the title template, the default preview and the icons. */
export function rootMetadata(locale: Locale) {
  return {
    metadataBase: new URL(SITE_URL),
    // Each route fills in its own title, and the template adds the app name to it.
    title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
    ...defaultPreview(locale),
    icons: {
      icon: [
        { url: '/favicon.ico', type: 'image/x-icon' },
        { url: '/favicon-32x32.png', type: 'image/png', sizes: '32x32' },
        { url: '/favicon-16x16.png', type: 'image/png', sizes: '16x16' },
      ],
      apple: { url: '/apple-touch-icon.png', sizes: '180x180' },
    },
    manifest: '/site.webmanifest',
  } satisfies Metadata
}
