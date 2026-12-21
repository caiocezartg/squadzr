import { describe, expect, it } from 'vitest'
import { SITE_PREVIEW_IMAGE } from '@/lib/site-metadata'
import { gamePageMetadata } from './game-page-metadata'

const LANGUAGES = {
  en: 'https://squadzr.app/games/valorant',
  'pt-BR': 'https://squadzr.app/pt-br/games/valorant',
  'x-default': 'https://squadzr.app/games/valorant',
}

describe('gamePageMetadata', () => {
  it('gives an indexable Game Page its title, self canonical, alternates and the default preview', () => {
    const metadata = gamePageMetadata({
      slug: 'valorant',
      locale: 'en',
      title: 'Valorant squads – find players',
      description: 'Find Valorant players on Squadzr.',
      indexable: true,
    })

    expect(metadata).toEqual({
      // The root template adds "· Squadzr".
      title: 'Valorant squads – find players',
      description: 'Find Valorant players on Squadzr.',
      alternates: { canonical: 'https://squadzr.app/games/valorant', languages: LANGUAGES },
      openGraph: {
        siteName: 'Squadzr',
        type: 'website',
        title: 'Valorant squads – find players',
        description: 'Find Valorant players on Squadzr.',
        url: 'https://squadzr.app/games/valorant',
        locale: 'en_US',
        images: [SITE_PREVIEW_IMAGE],
      },
      twitter: {
        card: 'summary_large_image',
        title: 'Valorant squads – find players',
        description: 'Find Valorant players on Squadzr.',
        images: [SITE_PREVIEW_IMAGE],
      },
    })
    expect(metadata).not.toHaveProperty('robots')
  })

  it('keeps a Game Page outside the popular list out of the index, its links followed', () => {
    const metadata = gamePageMetadata({
      slug: 'valorant',
      locale: 'pt-BR',
      title: 'Squads de Valorant – ache jogadores',
      description: 'Ache jogadores de Valorant no Squadzr.',
      indexable: false,
    })

    expect(metadata.robots).toEqual({ index: false, follow: true })
    expect(metadata.alternates).toEqual({
      canonical: 'https://squadzr.app/pt-br/games/valorant',
      languages: LANGUAGES,
    })
    expect(metadata.openGraph).toMatchObject({
      url: 'https://squadzr.app/pt-br/games/valorant',
      locale: 'pt_BR',
    })
  })
})
