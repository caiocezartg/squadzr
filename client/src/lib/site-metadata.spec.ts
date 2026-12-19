import { describe, expect, it } from 'vitest'
import {
  absoluteUrl,
  defaultPreview,
  landingMetadata,
  publicPageLanguages,
  publicPageMetadata,
  rootMetadata,
  siteDescription,
  siteTitle,
  SQUADS_METADATA,
} from './site-metadata'

const image = {
  url: '/og-landing.png',
  width: 1200,
  height: 630,
  alt: expect.stringContaining('Squadzr'),
  type: 'image/png',
}

describe('the site texts', () => {
  it('keeps the English title and description as they were', () => {
    expect(siteTitle('en')).toBe('Squadzr — Find your gaming squad')
    expect(siteDescription('en')).toBe(
      'Fill your team for LoL, CS, Valorant, Dota and more. Find the players your squad is missing, sign in with Discord and get into the match tonight. Free.'
    )
  })

  it('has its own Portuguese title and description', () => {
    expect(siteTitle('pt-BR')).toBe('Squadzr — Encontre seu squad para jogar')
    expect(siteDescription('pt-BR')).toContain('Discord')
    expect(siteDescription('pt-BR')).not.toBe(siteDescription('en'))
  })
})

describe('the default metadata', () => {
  it('resolves every relative URL against the production origin', () => {
    expect(rootMetadata('en').metadataBase.href).toBe('https://squadzr.app/')
  })

  it('gives every page the landing preview in its language: title, description and the 1200×630 image', () => {
    for (const locale of ['en', 'pt-BR'] as const) {
      const metadata = rootMetadata(locale)
      expect(metadata.description).toBe(siteDescription(locale))
      expect(metadata.openGraph).toEqual({
        siteName: 'Squadzr',
        type: 'website',
        title: siteTitle(locale),
        description: siteDescription(locale),
        images: [image],
      })
    }
  })

  it('asks X for the large image card', () => {
    expect(rootMetadata('pt-BR').twitter).toEqual({
      card: 'summary_large_image',
      title: siteTitle('pt-BR'),
      description: siteDescription('pt-BR'),
      images: [image],
    })
  })

  it('keeps the title template and the icons', () => {
    const metadata = rootMetadata('en')
    expect(metadata.title).toEqual({ default: 'Squadzr', template: '%s · Squadzr' })
    expect(metadata.icons.apple).toEqual({ url: '/apple-touch-icon.png', sizes: '180x180' })
    expect(metadata.manifest).toBe('/site.webmanifest')
  })

  it('shares the preview with pages that fall back to it, without claiming an address', () => {
    expect(rootMetadata('en')).toMatchObject(defaultPreview('en'))
    expect(defaultPreview('en').openGraph).not.toHaveProperty('url')
  })

  it('declares a query-free canonical on the Squad Board', () => {
    expect(SQUADS_METADATA.title).toBe('Squads')
    expect(SQUADS_METADATA.alternates).toEqual({ canonical: '/squads' })
  })
})

describe('public page metadata', () => {
  it('names both languages and English for any other, with absolute URLs', () => {
    expect(publicPageLanguages('/')).toEqual({
      en: 'https://squadzr.app',
      'pt-BR': 'https://squadzr.app/pt-br',
      'x-default': 'https://squadzr.app',
    })
    expect(publicPageLanguages('/terms')).toEqual({
      en: 'https://squadzr.app/terms',
      'pt-BR': 'https://squadzr.app/pt-br/terms',
      'x-default': 'https://squadzr.app/terms',
    })
  })

  it.each([
    { locale: 'en', canonical: 'https://squadzr.app/privacy', ogLocale: 'en_US' },
    { locale: 'pt-BR', canonical: 'https://squadzr.app/pt-br/privacy', ogLocale: 'pt_BR' },
  ] as const)(
    'gives a $locale page a self canonical, the alternates and its preview in that language',
    ({ locale, canonical, ogLocale }) => {
      const metadata = publicPageMetadata({
        path: '/privacy',
        locale,
        title: 'Page title',
        description: 'Page description',
      })

      expect(metadata).toEqual({
        title: 'Page title',
        description: 'Page description',
        alternates: { canonical, languages: publicPageLanguages('/privacy') },
        openGraph: {
          siteName: 'Squadzr',
          type: 'website',
          title: 'Page title',
          description: 'Page description',
          url: canonical,
          locale: ogLocale,
          images: [image],
        },
        twitter: {
          card: 'summary_large_image',
          title: 'Page title',
          description: 'Page description',
          images: [image],
        },
      })
    }
  )

  it('gives the landing an absolute title in each language, so the root template never doubles the app name', () => {
    expect(landingMetadata('en').title).toEqual({ absolute: 'Squadzr — Find your gaming squad' })
    expect(landingMetadata('pt-BR').title).toEqual({
      absolute: 'Squadzr — Encontre seu squad para jogar',
    })
  })

  it('puts the landing of each language at its own canonical, with the localized preview text', () => {
    const portuguese = landingMetadata('pt-BR')

    expect(landingMetadata('en').alternates).toEqual({
      canonical: 'https://squadzr.app',
      languages: publicPageLanguages('/'),
    })
    expect(portuguese.alternates).toEqual({
      canonical: 'https://squadzr.app/pt-br',
      languages: publicPageLanguages('/'),
    })
    expect(portuguese.description).toBe(siteDescription('pt-BR'))
    expect(portuguese.openGraph).toMatchObject({
      title: siteTitle('pt-BR'),
      description: siteDescription('pt-BR'),
      url: 'https://squadzr.app/pt-br',
      locale: 'pt_BR',
    })
    expect(portuguese.twitter).toMatchObject({
      title: siteTitle('pt-BR'),
      description: siteDescription('pt-BR'),
    })
  })

  it('writes absolute URLs on the production origin, the root without a trailing slash as Next does', () => {
    expect(absoluteUrl('/')).toBe('https://squadzr.app')
    expect(absoluteUrl('/pt-br/terms')).toBe('https://squadzr.app/pt-br/terms')
  })
})
