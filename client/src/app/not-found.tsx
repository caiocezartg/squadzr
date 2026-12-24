import type { Metadata } from 'next'
import { useLocale } from 'next-intl'
import { LocaleSync } from '@/components/layout/locale-sync'
import { NotFound } from '@/components/ui/not-found'

// The root layout's title template adds the app name.
export const metadata: Metadata = {
  title: 'Page not found',
}

/**
 * Unknown URLs render this page on its own, with no shell around it and its content in the server HTML.
 * It replaces the group layouts, so it keeps the document in its language itself (see LocaleSync).
 */
export default function NotFoundPage() {
  return (
    <main className="relative min-h-dvh">
      <LocaleSync locale={useLocale()} />
      <NotFound />
    </main>
  )
}
