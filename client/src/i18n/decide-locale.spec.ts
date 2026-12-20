import { describe, expect, it } from 'vitest'
import { decideLocale, type LocaleRequest } from './decide-locale'
import { localizedPath, publicPageOf, splitLocalePrefix } from './public-paths'

function request(
  pathname: string,
  { search = '', cookie, acceptLanguage }: Partial<Omit<LocaleRequest, 'pathname'>> = {}
): LocaleRequest {
  return { pathname, search, cookie, acceptLanguage }
}

describe('decideLocale', () => {
  it.each([
    {
      name: '/ with no cookie and no Accept-Language (Googlebot) renders English',
      request: request('/'),
      decision: { kind: 'render', locale: 'en' },
    },
    {
      name: '/ with Accept-Language pt-BR is sent to /pt-br',
      request: request('/', { acceptLanguage: 'pt-BR,pt;q=0.9,en;q=0.8' }),
      decision: { kind: 'redirect', location: '/pt-br' },
    },
    {
      name: '/ with any Portuguese Accept-Language is sent to /pt-br',
      request: request('/', { acceptLanguage: 'pt-PT' }),
      decision: { kind: 'redirect', location: '/pt-br' },
    },
    {
      name: '/ with the en cookie and Accept-Language pt-BR renders English',
      request: request('/', { cookie: 'en', acceptLanguage: 'pt-BR' }),
      decision: { kind: 'render', locale: 'en' },
    },
    {
      name: '/ with the pt-BR cookie is sent to /pt-br',
      request: request('/', { cookie: 'pt-BR' }),
      decision: { kind: 'redirect', location: '/pt-br' },
    },
    {
      name: '/ with an unsupported cookie falls back to Accept-Language',
      request: request('/', { cookie: 'fr', acceptLanguage: 'pt-BR' }),
      decision: { kind: 'redirect', location: '/pt-br' },
    },
    {
      name: '/ with English Accept-Language renders English',
      request: request('/', { acceptLanguage: 'en-US,en;q=0.9' }),
      decision: { kind: 'render', locale: 'en' },
    },
    {
      name: '/pt-br with the en cookie renders Portuguese',
      request: request('/pt-br', { cookie: 'en' }),
      decision: { kind: 'render', locale: 'pt-BR' },
    },
    {
      name: '/pt-br with English Accept-Language renders Portuguese',
      request: request('/pt-br/terms', { acceptLanguage: 'en-US' }),
      decision: { kind: 'render', locale: 'pt-BR' },
    },
    {
      name: '/pt-br with the pt-BR cookie renders Portuguese, never redirecting',
      request: request('/pt-br/privacy', { cookie: 'pt-BR' }),
      decision: { kind: 'render', locale: 'pt-BR' },
    },
    {
      name: '/privacy?x=1 keeps its query string on the way to /pt-br/privacy',
      request: request('/privacy', { search: '?x=1', cookie: 'pt-BR' }),
      decision: { kind: 'redirect', location: '/pt-br/privacy?x=1' },
    },
    {
      name: '/terms is sent to /pt-br/terms',
      request: request('/terms', { acceptLanguage: 'pt-BR' }),
      decision: { kind: 'redirect', location: '/pt-br/terms' },
    },
    {
      name: '/about with no cookie and no Accept-Language (Googlebot) renders English',
      request: request('/about'),
      decision: { kind: 'render', locale: 'en' },
    },
    {
      name: '/about with Accept-Language pt-BR is sent to /pt-br/about',
      request: request('/about', { acceptLanguage: 'pt-BR,pt;q=0.9' }),
      decision: { kind: 'redirect', location: '/pt-br/about' },
    },
    {
      name: '/about with the en cookie and Accept-Language pt-BR renders English',
      request: request('/about', { cookie: 'en', acceptLanguage: 'pt-BR' }),
      decision: { kind: 'render', locale: 'en' },
    },
    {
      name: '/pt-br/about with the en cookie renders Portuguese, never redirecting',
      request: request('/pt-br/about', { cookie: 'en' }),
      decision: { kind: 'render', locale: 'pt-BR' },
    },
    {
      name: '/squads with the pt-BR cookie renders Portuguese in place',
      request: request('/squads', { cookie: 'pt-BR' }),
      decision: { kind: 'render', locale: 'pt-BR' },
    },
    {
      name: '/squads with Accept-Language pt-BR renders Portuguese in place',
      request: request('/squads', { search: '?search=valorant', acceptLanguage: 'pt-BR' }),
      decision: { kind: 'render', locale: 'pt-BR' },
    },
    {
      name: '/squads with neither renders English in place',
      request: request('/squads'),
      decision: { kind: 'render', locale: 'en' },
    },
    {
      name: '/squads/ABC123 with the pt-BR cookie renders Portuguese in place',
      request: request('/squads/ABC123', { cookie: 'pt-BR' }),
      decision: { kind: 'render', locale: 'pt-BR' },
    },
    {
      name: '/squads/ABC123 with the en cookie and Accept-Language pt-BR renders English in place',
      request: request('/squads/ABC123', { cookie: 'en', acceptLanguage: 'pt-BR' }),
      decision: { kind: 'render', locale: 'en' },
    },
    {
      name: '/admin with Accept-Language pt-BR renders Portuguese in place',
      request: request('/admin', { acceptLanguage: 'pt-BR' }),
      decision: { kind: 'render', locale: 'pt-BR' },
    },
    {
      name: 'an unknown path renders the visitor’s choice in place',
      request: request('/missing', { cookie: 'pt-BR' }),
      decision: { kind: 'render', locale: 'pt-BR' },
    },
  ] as const)('$name', ({ request, decision }) => {
    expect(decideLocale(request)).toEqual(decision)
  })
})

describe('public paths', () => {
  it('reads the /pt-br prefix only as a whole segment', () => {
    expect(splitLocalePrefix('/pt-br')).toEqual({ locale: 'pt-BR', path: '/' })
    expect(splitLocalePrefix('/pt-br/terms')).toEqual({ locale: 'pt-BR', path: '/terms' })
    expect(splitLocalePrefix('/pt-brx')).toEqual({ locale: undefined, path: '/pt-brx' })
    expect(splitLocalePrefix('/PT-BR')).toEqual({ locale: undefined, path: '/PT-BR' })
  })

  it('finds the public page of a URL path in either language, and none in the app', () => {
    expect(publicPageOf('/')).toEqual({ path: '/', locale: 'en' })
    expect(publicPageOf('/pt-br/privacy')).toEqual({ path: '/privacy', locale: 'pt-BR' })
    expect(publicPageOf('/about')).toEqual({ path: '/about', locale: 'en' })
    expect(publicPageOf('/pt-br/about')).toEqual({ path: '/about', locale: 'pt-BR' })
    expect(publicPageOf('/squads')).toBeNull()
    expect(publicPageOf('/pt-br/squads')).toBeNull()
  })

  it('puts the Portuguese twin under /pt-br and leaves English unprefixed', () => {
    expect(localizedPath('/', 'en')).toBe('/')
    expect(localizedPath('/', 'pt-BR')).toBe('/pt-br')
    expect(localizedPath('/terms', 'en')).toBe('/terms')
    expect(localizedPath('/terms', 'pt-BR')).toBe('/pt-br/terms')
  })
})
