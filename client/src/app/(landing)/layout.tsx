import { getLocale } from 'next-intl/server'
import type { ReactNode } from 'react'
import { LocaleSync } from '@/components/layout/locale-sync'

/**
 * The layout of the landing: its own page, with no sidebar. The landing's sections carry their own
 * chrome. The hero's Anton family loads in the root layout, which the Squad card shares. The page's
 * language comes from its URL, so a document that arrives from the app in another one renders again
 * in it (see LocaleSync).
 */
export default async function LandingLayout({ children }: { readonly children: ReactNode }) {
  return (
    <div id="root" className="bg-bg min-h-screen">
      <LocaleSync locale={await getLocale()} />
      <main>{children}</main>
    </div>
  )
}
