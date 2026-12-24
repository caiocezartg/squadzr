/**
 * LocaleSync (#209). The root layout renders once per document, so a page the server rendered in
 * another language than the document's refreshes the route, once, and the root layout renders again
 * in the page's language. A page in the document's language does nothing.
 */

import { render } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it } from 'vitest'
import type { Locale } from '@/i18n/locales'
import en from '@/locales/en.json'
import ptBR from '@/locales/pt-BR.json'
import { createHarnessNavigation } from '@/test/navigation'
import { LocaleSync } from './locale-sync'

const MESSAGES = { en, 'pt-BR': ptBR } as const

/** A page the server rendered in `pageLocale`, in a document whose root layout holds `documentLocale`. */
function page(documentLocale: Locale, pageLocale: Locale) {
  return (
    <NextIntlClientProvider locale={documentLocale} messages={MESSAGES[documentLocale]}>
      <LocaleSync locale={pageLocale} />
    </NextIntlClientProvider>
  )
}

describe('LocaleSync', () => {
  it("does nothing when the page is in the document's language", () => {
    const navigation = createHarnessNavigation('/pt-br')

    render(page('pt-BR', 'pt-BR'))

    expect(navigation.calls).toEqual([])
  })

  it('refreshes the route once when the page is in another language', () => {
    const navigation = createHarnessNavigation('/squads')

    const view = render(page('pt-BR', 'en'))
    // A render that brings nothing new, as a refresh that left the document as it was, asks no more.
    view.rerender(page('pt-BR', 'en'))

    expect(navigation.calls).toEqual([{ method: 'refresh' }])
  })

  it("stops once the refresh brings the document to the page's language", () => {
    const navigation = createHarnessNavigation('/squads')

    const view = render(page('pt-BR', 'en'))
    view.rerender(page('en', 'en'))

    expect(navigation.calls).toEqual([{ method: 'refresh' }])
  })

  it('refreshes again for a later move into another language', () => {
    const navigation = createHarnessNavigation('/squads')

    const view = render(page('en', 'en'))
    view.rerender(page('en', 'pt-BR'))
    view.rerender(page('pt-BR', 'pt-BR'))
    view.rerender(page('pt-BR', 'en'))

    expect(navigation.calls).toEqual([{ method: 'refresh' }, { method: 'refresh' }])
  })
})
