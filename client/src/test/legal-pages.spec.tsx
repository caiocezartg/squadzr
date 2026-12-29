/**
 * The legal pages (#162): the Privacy Policy at `/privacy` and the Terms of Use at `/terms`. Both are
 * public, render on the server in either language, show when they were last updated, and carry their
 * own title and description.
 */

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
import { parsePageJsonLd, renderIn, serverRequest } from './server-render'

vi.mock('next-intl/server', async () => (await import('./server-render')).nextIntlServer)

beforeEach(() => {
  serverRequest.locale = 'en'
})

describe('privacy policy page', () => {
  it('renders the policy in English with its last update and contact channel', () => {
    const html = renderIn('en', <PrivacyPage />)

    expect(html).toContain('<h1')
    expect(html).toContain('Privacy Policy')
    expect(html).toContain('Last updated: December 29, 2026')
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
    // The provider, its region, the direct connection and the retention of error reports.
    expect(html).toContain('stores its reports in the European Union (Frankfurt, Germany)')
    expect(html).toContain('your browser connects directly to Sentry')
    expect(html).toContain('It keeps your browser and operating system with the report')
    expect(html).toContain('It does not keep the IP address, but it may keep what the address')
    expect(html).toContain('Error and request reports in Sentry: deleted after 30 days')
  })

  it('renders the policy in Portuguese', () => {
    const html = renderIn('pt-BR', <PrivacyPage />)

    expect(html).toContain('Política de Privacidade')
    expect(html).toContain('Última atualização: 29 de dezembro de 2026')
    expect(html).toContain('LGPD')
    expect(html).toContain('Hostinger hospeda a API e o banco de dados PostgreSQL')
    expect(html).toContain('armazena os backups do banco de dados no R2')
    expect(html).toContain('desconectada do Squadzr')
    expect(html).toContain('(VPS)')
    expect(html).toContain('nomes, capas, imagens e detalhes dos jogos')
    expect(html).toContain('só carrega quando você dá play em um trailer')
    expect(html).toContain('Cloudflare Web Analytics: contagem de visitas')
    expect(html).toContain('guarda os relatórios na União Europeia (Frankfurt, Alemanha)')
    expect(html).toContain('o seu navegador se conecta diretamente ao Sentry')
    expect(html).toContain('Ele guarda o navegador e o sistema operacional com o relatório')
    expect(html).toContain('Ele não guarda o endereço IP, mas pode guardar o que esse endereço')
    expect(html).toContain('no Sentry: apagados depois de 30 dias')
  })

  it.each([
    [
      'en',
      [
        'Our bot sends you a direct message',
        'Legal basis: your consent (LGPD, art. 7, I)',
        'The messages stay in Discord',
        'Discord notice settings: until your account is deleted',
        'Chat messages: deleted with the Squad or with your account',
        'you answered our offer to turn on Discord notices',
        'a random code that proves the return came from your request',
        'You can delete your account at any time in Settings',
        'what admin audit records and catalog imports recorded about your account',
        'your name and avatar in notifications other people already received',
        'Technical server logs: may contain the IP address and the internal ID of your account',
        'backups for up to 30 days',
      ],
    ],
    [
      'pt-BR',
      [
        'O nosso bot envia uma mensagem direta',
        'Base legal: o seu consentimento (LGPD, art. 7º, I)',
        'As mensagens ficam no Discord',
        'Configurações dos avisos no Discord: até a sua conta ser apagada',
        'Mensagens do chat: apagadas com o Squad ou com a sua conta',
        'você respondeu à nossa oferta de ligar os avisos no Discord',
        'um código aleatório que prova que a volta veio do seu pedido',
        'Você pode apagar a sua conta a qualquer momento em Configurações',
        'o que os registros de auditoria e as importações do catálogo registraram sobre a sua conta',
        'o seu nome e avatar em notificações que outras pessoas já receberam',
        'Registros técnicos do servidor (logs): podem conter o endereço IP e o código interno da sua conta',
        'os backups, por até 30 dias',
      ],
    ],
  ] as const)('covers notices, chat and account deletion (%s)', (locale, statements) => {
    const html = renderIn(locale, <PrivacyPage />)

    for (const statement of statements) expect(html).toContain(statement)
  })

  it('has its own title and description in the request language', async () => {
    expect(await privacyMetadata()).toMatchObject({
      title: 'Privacy Policy',
      description: expect.stringContaining('Discord') as unknown,
    })

    serverRequest.locale = 'pt-BR'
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

    serverRequest.locale = 'pt-BR'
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
    serverRequest.locale = 'pt-BR'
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
    expect(html).toContain('Last updated: December 28, 2026')
    expect(html).toContain('Brazil')
    expect(html).toContain('You can delete your account in Settings')
    expect(html).toContain('href="mailto:support@squadzr.app"')
  })

  it('renders the terms in Portuguese', () => {
    const html = renderIn('pt-BR', <TermsPage />)

    expect(html).toContain('Termos de Uso')
    expect(html).toContain('Brasil')
    expect(html).toContain('Última atualização: 28 de dezembro de 2026')
    expect(html).toContain('Você pode apagar a sua conta em Configurações')
  })

  it('has its own title and description in the request language', async () => {
    expect(await termsMetadata()).toMatchObject({
      title: 'Terms of Use',
      description: expect.any(String) as unknown,
    })

    serverRequest.locale = 'pt-BR'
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
