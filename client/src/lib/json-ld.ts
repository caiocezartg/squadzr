import type { Locale } from '@/i18n/locales'
import { publicPageUrl, SITE_NAME, SITE_URL, siteDescription } from './site-metadata'

export const SITE_LOGO_URL = `${SITE_URL}/squadzr-logo.svg`

export interface FaqEntry {
  readonly question: string
  readonly answer: string
}

export interface WebSiteJsonLd {
  readonly '@type': 'WebSite'
  readonly '@id': string
  readonly name: string
  readonly url: string
  readonly inLanguage: Locale
  readonly publisher: { readonly '@id': string }
}

export interface OrganizationJsonLd {
  readonly '@type': 'Organization'
  readonly '@id': string
  readonly name: string
  readonly url: string
  readonly logo: string
  readonly sameAs: readonly string[]
  /** The About page, which describes the organization, in the language of the render. */
  readonly mainEntityOfPage: string
}

export interface WebApplicationJsonLd {
  readonly '@type': 'WebApplication'
  readonly '@id': string
  readonly name: string
  readonly url: string
  readonly description: string
  readonly inLanguage: Locale
  readonly applicationCategory: 'GameApplication'
  readonly operatingSystem: 'Web'
  readonly offers: {
    readonly '@type': 'Offer'
    readonly price: 0
    readonly priceCurrency: 'USD'
  }
}

export interface FaqPageJsonLd {
  readonly '@type': 'FAQPage'
  readonly '@id': string
  readonly inLanguage: Locale
  readonly mainEntity: readonly {
    readonly '@type': 'Question'
    readonly name: string
    readonly acceptedAnswer: {
      readonly '@type': 'Answer'
      readonly text: string
    }
  }[]
}

/** One step of a page's trail, from the site down to the page: its name and absolute URL. */
export interface Breadcrumb {
  readonly name: string
  readonly url: string
}

export interface BreadcrumbListJsonLd {
  readonly '@type': 'BreadcrumbList'
  readonly '@id': string
  readonly itemListElement: readonly {
    readonly '@type': 'ListItem'
    readonly position: number
    readonly name: string
    readonly item: string
  }[]
}

export type JsonLdNode =
  | WebSiteJsonLd
  | OrganizationJsonLd
  | WebApplicationJsonLd
  | FaqPageJsonLd
  | BreadcrumbListJsonLd

export interface JsonLdGraph {
  readonly '@context': 'https://schema.org'
  readonly '@graph': readonly JsonLdNode[]
}

const ORGANIZATION_ID = `${SITE_URL}/#organization`

/** The site's home in `locale`, where the site-wide and landing nodes live: `/` or `/pt-br`. */
function homeUrl(locale: Locale): string {
  return publicPageUrl('/', locale)
}

/** The site in the language of the render, at the home URL of that language. */
export function buildWebSiteJsonLd(locale: Locale): WebSiteJsonLd {
  const url = homeUrl(locale)
  return {
    '@type': 'WebSite',
    '@id': `${url}/#website`,
    name: SITE_NAME,
    url,
    inLanguage: locale,
    publisher: { '@id': ORGANIZATION_ID },
  }
}

/**
 * The organization behind the site. Its `@id` is the same on every page and in both languages; only
 * the About page it points to as `mainEntityOfPage` follows the language of the render.
 */
export function buildOrganizationJsonLd(locale: Locale): OrganizationJsonLd {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: SITE_NAME,
    url: SITE_URL,
    logo: SITE_LOGO_URL,
    sameAs: [],
    mainEntityOfPage: publicPageUrl('/about', locale),
  }
}

/** The web app as the landing of `locale` presents it, with that landing's description. */
export function buildWebApplicationJsonLd(locale: Locale): WebApplicationJsonLd {
  const url = homeUrl(locale)
  return {
    '@type': 'WebApplication',
    '@id': `${url}/#webapp`,
    name: SITE_NAME,
    url,
    description: siteDescription(locale),
    inLanguage: locale,
    applicationCategory: 'GameApplication',
    operatingSystem: 'Web',
    offers: {
      '@type': 'Offer',
      price: 0,
      priceCurrency: 'USD',
    },
  }
}

/** The landing's FAQ in `locale`, on that landing's URL. */
export function buildFaqPageJsonLd(items: readonly FaqEntry[], locale: Locale): FaqPageJsonLd {
  return {
    '@type': 'FAQPage',
    '@id': `${homeUrl(locale)}/#faq`,
    inLanguage: locale,
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }
}

/**
 * A page's trail as `BreadcrumbList`, positions from 1. The page is the last step; its URL names the
 * list, so each page has its own.
 */
export function buildBreadcrumbListJsonLd(
  breadcrumbs: readonly Breadcrumb[]
): BreadcrumbListJsonLd {
  const page = breadcrumbs.at(-1)
  return {
    '@type': 'BreadcrumbList',
    '@id': `${page?.url ?? SITE_URL}#breadcrumb`,
    itemListElement: breadcrumbs.map((breadcrumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: breadcrumb.name,
      item: breadcrumb.url,
    })),
  }
}

export function buildJsonLdGraph(nodes: readonly JsonLdNode[]): JsonLdGraph {
  return {
    '@context': 'https://schema.org',
    '@graph': nodes,
  }
}

/** Structured data shared by every public page: the site and the organization behind it. */
export function buildPublicPageJsonLd(locale: Locale): JsonLdGraph {
  return buildJsonLdGraph([buildWebSiteJsonLd(locale), buildOrganizationJsonLd(locale)])
}

/**
 * Structured data for a Game Page: the nodes every public page shares, as `buildPublicPageJsonLd`
 * builds them, and the trail the page shows.
 */
export function buildGamePageJsonLd(
  locale: Locale,
  breadcrumbs: readonly Breadcrumb[]
): JsonLdGraph {
  return buildJsonLdGraph([
    ...buildPublicPageJsonLd(locale)['@graph'],
    buildBreadcrumbListJsonLd(breadcrumbs),
  ])
}

/** Structured data for the landing: the shared public nodes, the web app and the rendered FAQ. */
export function buildLandingJsonLd(locale: Locale, faqItems: readonly FaqEntry[]): JsonLdGraph {
  return buildJsonLdGraph([
    buildWebSiteJsonLd(locale),
    buildOrganizationJsonLd(locale),
    buildWebApplicationJsonLd(locale),
    buildFaqPageJsonLd(faqItems, locale),
  ])
}

/**
 * Serializes JSON-LD for a `<script type="application/ld+json">` tag. Escaping `<` as `\u003c`
 * keeps a `</script>` inside any string from closing the script element while staying valid JSON.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
