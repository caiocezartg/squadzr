import { useLocale, useTranslations } from 'next-intl'
import type { Locale } from '@/i18n/locales'
import {
  buildLandingJsonLd,
  buildPublicPageJsonLd,
  serializeJsonLd,
  type FaqEntry,
  type JsonLdGraph,
} from '@/lib/json-ld'

/**
 * Renders one `<script type="application/ld+json">` tag with `<` escaped so a `</script>` inside
 * a string cannot close the element.
 */
export function JsonLd({ data }: { readonly data: JsonLdGraph }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  )
}

/** Shared JSON-LD for public pages (privacy, terms): `WebSite` in the rendered locale and `Organization`. */
export function PublicPageJsonLd() {
  const locale = useLocale() as Locale
  return <JsonLd data={buildPublicPageJsonLd(locale)} />
}

/**
 * Landing JSON-LD: `WebSite`, `Organization`, `WebApplication` and `FAQPage` built from the same
 * `landing.faq.items` entries the accordion renders.
 */
export function LandingJsonLd() {
  const locale = useLocale() as Locale
  const t = useTranslations('landing.faq')
  const items = t.raw('items') as readonly FaqEntry[]

  return <JsonLd data={buildLandingJsonLd(locale, items)} />
}
