import { getLocale } from 'next-intl/server'
import type { ReactNode } from 'react'
import { LandingFooter } from '@/components/landing/landing-footer'
import { LocaleSync } from '@/components/layout/locale-sync'

/**
 * The layout of the legal pages: public pages with no sidebar, like the landing, above the landing's
 * footer. Each page brings its own header (see LegalPage), so a move between them starts at the top of
 * the page, where the App Router scrolls to the changed segment. As on the landing, the URL's language
 * wins over the one a document from the app holds (see LocaleSync).
 */
export default async function LegalLayout({ children }: { readonly children: ReactNode }) {
  return (
    <div id="root" className="bg-bg flex min-h-screen flex-col">
      <LocaleSync locale={await getLocale()} />
      <div className="flex-1">{children}</div>
      <LandingFooter />
    </div>
  )
}
