import type { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import { publicPageMetadata } from '@/lib/site-metadata'
import { LEGAL_PATHS, type LegalDocumentKind } from './legal'

/**
 * A legal page's metadata in the language of its URL: its own title (the root template adds the app
 * name), description, canonical address and `hreflang` alternates. The link preview keeps the
 * default image and takes the page's own title and description.
 */
export async function legalMetadata(kind: LegalDocumentKind): Promise<Metadata> {
  const locale = await getLocale()
  const t = await getTranslations(`legal.${kind}`)

  return publicPageMetadata({
    path: LEGAL_PATHS[kind],
    locale,
    title: t('title'),
    description: t('description'),
  })
}
