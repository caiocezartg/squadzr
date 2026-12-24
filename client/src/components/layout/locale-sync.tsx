'use client'

import { useLocale } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import type { Locale } from '@/i18n/locales'

/**
 * Keeps the document's language in step with the page's. The root layout holds `<html lang>` and the
 * messages, and renders once per document: a client navigation renders only the segments that change.
 * A Public Page's language comes from its URL and the app's from the visitor's choice, so a move
 * between them can bring a page the server rendered in another language than the document's: `/pt-br`
 * opened by a visitor who prefers English, then the board, or the history back to `/pt-br` after the
 * choice changed in the app. Each group layout passes the language the server rendered it in; when it
 * differs from the document's, the route is refreshed, which renders the root layout again in the
 * page's language. A move within one language does nothing, and a refresh is asked once per mismatch.
 */
export function LocaleSync({ locale }: { readonly locale: Locale }) {
  const documentLocale = useLocale()
  const router = useRouter()
  const refreshedFor = useRef<string | null>(null)

  useEffect(() => {
    if (documentLocale === locale) {
      refreshedFor.current = null
      return
    }
    const mismatch = `${documentLocale}>${locale}`
    if (refreshedFor.current === mismatch) return
    refreshedFor.current = mismatch
    router.refresh()
  }, [documentLocale, locale, router])

  return null
}
