/**
 * The legal pages (#162): the Privacy Policy at `/privacy` and the Terms of Use at `/terms`. Both are
 * public, render on the server in either language, show when they were last updated, and carry their
 * own title and description.
 */

import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PrivacyPage, { generateMetadata as privacyMetadata } from '@/app/(legal)/privacy/page'
import TermsPage, { generateMetadata as termsMetadata } from '@/app/(legal)/terms/page'
import PortuguesePrivacyPage, {
  generateMetadata as portuguesePrivacyMetadata,
} from '@/app/(legal)/pt-br/privacy/page'
import PortugueseTermsPage, {
  generateMetadata as portugueseTermsMetadata,
} from '@/app/(legal)/pt-br/terms/page'
import LegalLayout from '@/app/(legal)/layout'
import { LandingFooter } from '@/components/landing/landing-footer'
import type { Locale } from '@/i18n/locales'
import en from '@/locales/en.json'
import ptBR from '@/locales/pt-BR.json'
import { ClockProvider } from '@/hooks/use-clock'
import { SessionProvider } from '@/hooks/use-session'

const MESSAGES = { en, 'pt-BR': ptBR } as const

// The request's language, which `getLocale` and `getTranslations` read on the server.
let requestLocale: Locale = 'en'

vi.mock('next-intl/server', () => ({
  getLocale: () => Promise.resolve(requestLocale),
  getTranslations: (namespace?: string) =>
    Promise.resolve(
      createTranslator({
        locale: requestLocale,
        messages: MESSAGES[requestLocale],
        namespace: namespace as never,
      })
    ),
}))

function renderIn(locale: Locale, element: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="UTC">
      <ClockProvider>
        <SessionProvider initialSession={null}>{element}</SessionProvider>
      </ClockProvider>
    </NextIntlClientProvider>
  )
}

function parsePageJsonLd(html: string): {
  '@context': string
  '@graph': Array<Record<string, unknown>>
} {
  const matches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  expect(matches).toHaveLength(1)
  return JSON.parse(matches[0]![1]!) as {
    '@context': string
    '@graph': Array<Record<string, unknown>>
  }
}

beforeEach(() => {
  requestLocale = 'en'
})

describe('privacy policy page', () => {
  it('renders the policy in English with its last update and contact channel', () => {
    const html = renderIn('en', <PrivacyPage />)

    expect(html).toContain('<h1')
    expect(html).toContain('Privacy Policy')
    expect(html).toContain('Last updated: December 23, 2026')
    expect(html).toContain('href="mailto:support@squadzr.app"')
    // What Discord sends, by the scopes Better Auth requests: identify and email.
    expect(html).toContain('email address')
    expect(html).toContain('IP address')
    expect(html).toContain('Hostinger hosts the API and the PostgreSQL database')
    expect(html).toContain('stores database backups in R2')
    expect(html).toContain('disconnected from Squadzr')
    expect(html).toContain('(VPS)')
    expect(html).toContain('NEXT_LOCALE')
    expect(html).toContain('game names, covers, images and details')
    expect(html).toContain('player loads only when you play a trailer')
    expect(html).toContain('Cloudflare Web Analytics: visit counts')
  })

  it('renders the policy in Portuguese', () => {
    const html = renderIn('pt-BR', <PrivacyPage />)

    expect(html).toContain('Política de Privacidade')
    expect(html).toContain('Última atualização: 23 de dezembro de 2026')
    expect(html).toContain('LGPD')
    expect(html).toContain('Hostinger hospeda a API e o banco de dados PostgreSQL')
    expect(html).toContain('armazena os backups do banco de dados no R2')
    expect(html).toContain('desconectada do Squadzr')
    expect(html).toContain('(VPS)')
    expect(html).toContain('nomes, capas, imagens e detalhes dos jogos')
    expect(html).toContain('só carrega quando você dá play em um trailer')
    expect(html).toContain('Cloudflare Web Analytics: contagem de visitas')
  })

  it('has its own title and description in the request language', async () => {
    expect(await privacyMetadata()).toMatchObject({
      title: 'Privacy Policy',
      description: expect.stringContaining('Discord') as unknown,
    })

    requestLocale = 'pt-BR'
    expect(await privacyMetadata()).toMatchObject({ title: 'Política de Privacidade' })
  })

  it('declares a self canonical and the alternates of both languages', async () => {
    const languages = {
      en: 'https://squadzr.app/privacy',
      'pt-BR': 'https://squadzr.app/pt-br/privacy',
      'x-default': 'https://squadzr.app/privacy',
    }
    expect((await privacyMetadata()).alternates).toEqual({
      canonical: 'https://squadzr.app/privacy',
      languages,
    })

    requestLocale = 'pt-BR'
    const portuguese = await privacyMetadata()
    expect(portuguese.alternates).toEqual({
      canonical: 'https://squadzr.app/pt-br/privacy',
      languages,
    })
    expect(portuguese.openGraph).toMatchObject({
      title: 'Política de Privacidade',
      url: 'https://squadzr.app/pt-br/privacy',
      locale: 'pt_BR',
    })
  })

  it('renders one JSON-LD script with WebSite and Organization in the rendered locale', () => {
    const enGraph = parsePageJsonLd(renderIn('en', <PrivacyPage />))
    expect(enGraph['@context']).toBe('https://schema.org')
    expect(enGraph['@graph'].map((node) => node['@type'])).toEqual(['WebSite', 'Organization'])
    expect(enGraph['@graph'][0]).toMatchObject({ '@type': 'WebSite', inLanguage: 'en' })
    expect(enGraph['@graph'][1]).toMatchObject({
      '@type': 'Organization',
      logo: 'https://squadzr.app/squadzr-logo.svg',
      sameAs: [],
    })

    const ptGraph = parsePageJsonLd(renderIn('pt-BR', <PrivacyPage />))
    expect(ptGraph['@graph'][0]).toMatchObject({
      '@type': 'WebSite',
      url: 'https://squadzr.app/pt-br',
      inLanguage: 'pt-BR',
    })
  })
})

describe('Portuguese legal pages', () => {
  it('serve /pt-br/privacy and /pt-br/terms with the same pages and metadata, not copies', () => {
    expect(PortuguesePrivacyPage).toBe(PrivacyPage)
    expect(portuguesePrivacyMetadata).toBe(privacyMetadata)
    expect(PortugueseTermsPage).toBe(TermsPage)
    expect(portugueseTermsMetadata).toBe(termsMetadata)
  })

  it('keep their links home and to each other in Portuguese', async () => {
    requestLocale = 'pt-BR'
    const page = renderIn('pt-BR', <PrivacyPage />)
    const layout = renderIn('pt-BR', await LegalLayout({ children: 'document' }))

    expect(page).toContain('href="/pt-br"')
    expect(page).not.toContain('href="/"')
    expect(layout).toContain('href="/pt-br/privacy"')
    expect(layout).toContain('href="/pt-br/terms"')
    expect(layout).toContain('href="/pt-br#faq"')
  })
})

describe('legal layout', () => {
  it('gives each page a way home and puts the footer with both legal links below it', async () => {
    const page = renderIn('en', <PrivacyPage />)
    const layout = renderIn('en', await LegalLayout({ children: 'document' }))

    expect(page).toContain('aria-label="Squadzr home"')
    expect(page).toContain('href="/"')
    expect(page).toContain('<main')
    expect(layout).toContain('href="/privacy"')
    expect(layout).toContain('href="/terms"')
  })
})

describe('landing footer', () => {
  it('links both legal pages and states that Squadzr is not affiliated with Discord', () => {
    const html = renderIn('en', <LandingFooter />)

    expect(html).toContain('href="/privacy"')
    expect(html).toContain('href="/terms"')
    expect(html).toContain('not affiliated with, endorsed by, or sponsored by Discord Inc.')
  })

  it('points its in-page links at the landing, so they work from the legal pages too', () => {
    const html = renderIn('en', <LandingFooter />)

    expect(html).toContain('href="/#faq"')
    expect(html).not.toContain('href="#faq"')
  })
})

describe('terms of use page', () => {
  it('renders the terms in English with its last update', () => {
    const html = renderIn('en', <TermsPage />)

    expect(html).toContain('Terms of Use')
    expect(html).toContain('Last updated: November 14, 2026')
    expect(html).toContain('Brazil')
    expect(html).toContain('href="mailto:support@squadzr.app"')
  })

  it('renders the terms in Portuguese', () => {
    const html = renderIn('pt-BR', <TermsPage />)

    expect(html).toContain('Termos de Uso')
    expect(html).toContain('Brasil')
  })

  it('has its own title and description in the request language', async () => {
    expect(await termsMetadata()).toMatchObject({
      title: 'Terms of Use',
      description: expect.any(String) as unknown,
    })

    requestLocale = 'pt-BR'
    expect(await termsMetadata()).toMatchObject({ title: 'Termos de Uso' })
  })

  it('renders one JSON-LD script with WebSite and Organization in the rendered locale', () => {
    const enGraph = parsePageJsonLd(renderIn('en', <TermsPage />))
    expect(enGraph['@context']).toBe('https://schema.org')
    expect(enGraph['@graph'].map((node) => node['@type'])).toEqual(['WebSite', 'Organization'])
    expect(enGraph['@graph'][0]).toMatchObject({ '@type': 'WebSite', inLanguage: 'en' })

    const ptGraph = parsePageJsonLd(renderIn('pt-BR', <TermsPage />))
    expect(ptGraph['@graph'][0]).toMatchObject({ '@type': 'WebSite', inLanguage: 'pt-BR' })
  })
})
