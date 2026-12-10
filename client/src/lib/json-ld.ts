import type { Locale } from '@/i18n/locales'
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from './site-metadata'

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

export type JsonLdNode = WebSiteJsonLd | OrganizationJsonLd | WebApplicationJsonLd | FaqPageJsonLd

export interface JsonLdGraph {
  readonly '@context': 'https://schema.org'
  readonly '@graph': readonly JsonLdNode[]
}

const ORGANIZATION_ID = `${SITE_URL}/#organization`

export function buildWebSiteJsonLd(locale: Locale): WebSiteJsonLd {
  return {
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    name: SITE_NAME,
    url: SITE_URL,
    inLanguage: locale,
    publisher: { '@id': ORGANIZATION_ID },
  }
}

export function buildOrganizationJsonLd(): OrganizationJsonLd {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: SITE_NAME,
    url: SITE_URL,
    logo: SITE_LOGO_URL,
    sameAs: [],
  }
}

export function buildWebApplicationJsonLd(locale: Locale): WebApplicationJsonLd {
  return {
    '@type': 'WebApplication',
    '@id': `${SITE_URL}/#webapp`,
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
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

export function buildFaqPageJsonLd(items: readonly FaqEntry[], locale: Locale): FaqPageJsonLd {
  return {
    '@type': 'FAQPage',
    '@id': `${SITE_URL}/#faq`,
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

export function buildJsonLdGraph(nodes: readonly JsonLdNode[]): JsonLdGraph {
  return {
    '@context': 'https://schema.org',
    '@graph': nodes,
  }
}

/** Structured data shared by every public page: the site and the organization behind it. */
export function buildPublicPageJsonLd(locale: Locale): JsonLdGraph {
  return buildJsonLdGraph([buildWebSiteJsonLd(locale), buildOrganizationJsonLd()])
}

/** Structured data for the landing: the shared public nodes, the web app and the rendered FAQ. */
export function buildLandingJsonLd(locale: Locale, faqItems: readonly FaqEntry[]): JsonLdGraph {
  return buildJsonLdGraph([
    buildWebSiteJsonLd(locale),
    buildOrganizationJsonLd(),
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
