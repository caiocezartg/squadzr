import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { expect } from 'vitest'
import type { Locale } from '@/i18n/locales'
import en from '@/locales/en.json'
import ptBR from '@/locales/pt-BR.json'
import { ClockProvider } from '@/hooks/use-clock'
import { SessionProvider } from '@/hooks/use-session'

const MESSAGES = { en, 'pt-BR': ptBR } as const

/** The request's language, which `getLocale` and `getTranslations` read on the server. */
export const serverRequest: { locale: Locale } = { locale: 'en' }

/** The stand-in for `next-intl/server`; each spec mocks the module with it. */
export const nextIntlServer = {
  getLocale: () => Promise.resolve(serverRequest.locale),
  getTranslations: (namespace?: string) =>
    Promise.resolve(
      createTranslator({
        locale: serverRequest.locale,
        messages: MESSAGES[serverRequest.locale],
        namespace: namespace as never,
      })
    ),
}

/** The server HTML of `element` for a signed-out visitor. */
export function renderIn(locale: Locale, element: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="UTC">
      <ClockProvider>
        <SessionProvider initialSession={null}>{element}</SessionProvider>
      </ClockProvider>
    </NextIntlClientProvider>
  )
}

/** The structured data of a page, which must carry exactly one block. */
export function parsePageJsonLd(html: string): {
  '@context': string
  '@graph': Array<Record<string, unknown>>
} {
  const blocks = [
    ...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
  ].map(([, json = '']) => json)
  expect(blocks).toHaveLength(1)
  return JSON.parse(blocks.join('')) as {
    '@context': string
    '@graph': Array<Record<string, unknown>>
  }
}
