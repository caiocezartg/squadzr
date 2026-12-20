import { describe, expect, it } from 'vitest'
import sitemap from './sitemap'

/** The `hreflang` alternates of a public page, as the page itself declares them. */
function languages(path: string, portuguesePath: string) {
  return {
    en: `https://squadzr.app${path === '/' ? '' : path}`,
    'pt-BR': `https://squadzr.app${portuguesePath}`,
    'x-default': `https://squadzr.app${path === '/' ? '' : path}`,
  }
}

describe('sitemap', () => {
  it('lists every public page in both languages, each entry with the alternates of its page', () => {
    expect(sitemap()).toEqual([
      { url: 'https://squadzr.app', alternates: { languages: languages('/', '/pt-br') } },
      { url: 'https://squadzr.app/pt-br', alternates: { languages: languages('/', '/pt-br') } },
      {
        url: 'https://squadzr.app/privacy',
        alternates: { languages: languages('/privacy', '/pt-br/privacy') },
      },
      {
        url: 'https://squadzr.app/pt-br/privacy',
        alternates: { languages: languages('/privacy', '/pt-br/privacy') },
      },
      {
        url: 'https://squadzr.app/terms',
        alternates: { languages: languages('/terms', '/pt-br/terms') },
      },
      {
        url: 'https://squadzr.app/pt-br/terms',
        alternates: { languages: languages('/terms', '/pt-br/terms') },
      },
      {
        url: 'https://squadzr.app/about',
        alternates: { languages: languages('/about', '/pt-br/about') },
      },
      {
        url: 'https://squadzr.app/pt-br/about',
        alternates: { languages: languages('/about', '/pt-br/about') },
      },
    ])
  })

  it('never lists the Squad Board, Lobbies, admin routes or query URLs', () => {
    const urls = sitemap().map((entry) => entry.url)

    for (const url of urls) {
      expect(url).not.toContain('/squads')
      expect(url).not.toContain('/admin')
      expect(url).not.toContain('?')
    }
  })
})
