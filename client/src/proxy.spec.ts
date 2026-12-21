import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'
import { LOCALE_HEADER } from '@/i18n/locales'
import { config, proxy } from './proxy'

function pageRequest(url: string, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(new URL(url, 'https://squadzr.app'), { headers })
}

/** The request headers the proxy forwards to the render, as Next carries them on the response. */
function forwardedLocale(response: Response): string | null {
  return response.headers.get(`x-middleware-request-${LOCALE_HEADER}`)
}

describe('proxy', () => {
  it('sends an unprefixed public page to its /pt-br twin with a 307 that varies on both inputs', () => {
    const response = proxy(pageRequest('/privacy?x=1', { cookie: 'NEXT_LOCALE=pt-BR' }))

    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('https://squadzr.app/pt-br/privacy?x=1')
    expect(response.headers.get('vary')).toBe('Cookie, Accept-Language')
  })

  it('renders the landing in English for a crawler with no cookie and no Accept-Language', () => {
    const response = proxy(pageRequest('/'))

    expect(response.headers.get('location')).toBeNull()
    expect(response.headers.get('x-middleware-next')).toBe('1')
    expect(forwardedLocale(response)).toBe('en')
  })

  it('forwards Portuguese for a /pt-br page whatever the cookie says', () => {
    const response = proxy(pageRequest('/pt-br', { cookie: 'NEXT_LOCALE=en' }))

    expect(response.headers.get('location')).toBeNull()
    expect(forwardedLocale(response)).toBe('pt-BR')
  })

  it('forwards the visitor’s choice in the app, never redirecting', () => {
    const response = proxy(pageRequest('/squads/ABC123', { 'accept-language': 'pt-BR' }))

    expect(response.headers.get('location')).toBeNull()
    expect(forwardedLocale(response)).toBe('pt-BR')
  })

  it('sends /about to /pt-br/about for a Portuguese visitor and renders /pt-br/about in Portuguese', () => {
    const redirect = proxy(pageRequest('/about', { 'accept-language': 'pt-BR' }))
    expect(redirect.status).toBe(307)
    expect(redirect.headers.get('location')).toBe('https://squadzr.app/pt-br/about')
    expect(redirect.headers.get('vary')).toBe('Cookie, Accept-Language')

    const crawler = proxy(pageRequest('/about'))
    expect(crawler.headers.get('location')).toBeNull()
    expect(forwardedLocale(crawler)).toBe('en')

    const portuguese = proxy(pageRequest('/pt-br/about', { cookie: 'NEXT_LOCALE=en' }))
    expect(portuguese.headers.get('location')).toBeNull()
    expect(forwardedLocale(portuguese)).toBe('pt-BR')
  })

  it('replaces a locale header the client sent', () => {
    const response = proxy(pageRequest('/', { [LOCALE_HEADER]: 'pt-BR' }))

    expect(forwardedLocale(response)).toBe('en')
  })
})

describe('proxy matcher', () => {
  const [matcher = ''] = config.matcher
  // Next and vinext anchor the pattern at both ends.
  const pattern = new RegExp(`^${matcher}$`)

  it.each([
    '/',
    '/privacy',
    '/pt-br',
    '/pt-br/terms',
    '/about',
    '/pt-br/about',
    '/squads',
    '/squads/ABC123',
    '/admin/users',
  ])('runs on the page %s', (path) => {
    expect(pattern.test(path)).toBe(true)
  })

  it.each([
    '/api/auth/session',
    '/api',
    '/_next/static/chunks/app.js',
    '/_next/image',
    '/robots.txt',
    '/sitemap.xml',
    '/favicon.ico',
    '/apple-touch-icon.png',
    '/site.webmanifest',
    '/og-landing.png',
  ])('skips %s', (path) => {
    expect(pattern.test(path)).toBe(false)
  })
})
