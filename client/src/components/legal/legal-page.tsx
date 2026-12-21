import { PublicPageHeader } from '@/components/layout/public-page-header'
import { PublicPageJsonLd } from '@/components/seo/json-ld'
import type { LegalDocumentKind } from './legal'
import { LegalDocument } from './legal-document'

/**
 * A legal page: the public pages' plain header (the logo, back to the landing in the same language,
 * and the language switch), then the document. The legal layout adds the footer below.
 */
export function LegalPage({ kind }: { readonly kind: LegalDocumentKind }) {
  return (
    <>
      <PublicPageJsonLd />
      <PublicPageHeader />
      <main>
        <LegalDocument kind={kind} />
      </main>
    </>
  )
}
