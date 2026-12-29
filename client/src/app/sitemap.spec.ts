/**
 * The sitemap (#207, #209, #211): every fixed public page and the Game Page of every popular game that
 * owns its page, in both languages, each entry with the alternates of its page. The games come from
 * the API's popular list over a mixed catalog (../test/games-api), so a sitemap that read the wrong
 * list, kept a slug outside the contract or another game's slug, or enumerated the catalog fails here.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import sitemap from './sitemap'
import { PUBLIC_PAGE_PATHS } from '@/i18n/public-paths'
import { getHttpLog, httpError, httpOk, onHttp } from '@/test/http-router'
import {
  MIXED_CATALOG,
  MIXED_CATALOG_INDEXABLE_SLUGS,
  catalogGame,
  installGamesApi,
} from '@/test/games-api'

// `connection()` marks a render as a request. The suite renders outside one, so the marker is a no-op here.
vi.mock('next/server', () => ({ connection: () => Promise.resolve() }))

let consoleError: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  // No popular game unless a test installs a catalog; a later route wins.
  onHttp('GET', '/api/games/popular', () => httpOk({ totalGames: 0, games: [] }))
})

afterEach(() => {
  vi.restoreAllMocks()
})

/** The `hreflang` alternates of a public page, as the page itself declares them. */
function languages(path: string, portuguesePath: string) {
  return {
    en: `https://squadzr.app${path === '/' ? '' : path}`,
    'pt-BR': `https://squadzr.app${portuguesePath}`,
    'x-default': `https://squadzr.app${path === '/' ? '' : path}`,
  }
}

describe('sitemap', () => {
  it('lists every public page in both languages, each entry with the alternates of its page', async () => {
    expect(await sitemap()).toEqual([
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
})

const SITE = 'https://squadzr.app'

/** The two sitemap entries of a public page, English then Portuguese, with the alternates of its page. */
function pageEntries(path: string) {
  const portuguese = path === '/' ? '/pt-br' : `/pt-br${path}`
  return [
    {
      url: `${SITE}${path === '/' ? '' : path}`,
      alternates: { languages: languages(path, portuguese) },
    },
    { url: `${SITE}${portuguese}`, alternates: { languages: languages(path, portuguese) } },
  ]
}

/** The fixed public pages, as the test above lists them by hand. */
const FIXED_PAGES = PUBLIC_PAGE_PATHS.flatMap(pageEntries)

async function sitemapUrls(): Promise<string[]> {
  return (await sitemap()).map((entry) => entry.url)
}

describe('sitemap with the popular games', () => {
  it('lists the fixed public pages and exactly the popular games that own their page, in both languages', async () => {
    installGamesApi(MIXED_CATALOG)

    expect(await sitemap()).toEqual([
      ...FIXED_PAGES,
      ...MIXED_CATALOG_INDEXABLE_SLUGS.flatMap((slug) => pageEntries(`/games/${slug}`)),
    ])
    expect(consoleError).not.toHaveBeenCalled()
  })

  it('reads the popular list once, with the limit of 20, and never the catalog or a slug', async () => {
    installGamesApi(MIXED_CATALOG)

    await sitemap()

    const reads = getHttpLog().map((request) => ({
      path: request.path,
      limit: request.query.get('limit'),
    }))
    expect(reads).toEqual([{ path: '/api/games/popular', limit: '20' }])
  })

  it('lists a shared slug once, for the game that owns it, and not at all when its owner is outside the list', async () => {
    installGamesApi(MIXED_CATALOG)
    const urls = await sitemapUrls()

    // League Duplicate ranks above League of Legends, which owns the slug: one pair of URLs.
    expect(urls.filter((url) => url === `${SITE}/games/league-of-legends`)).toHaveLength(1)
    expect(urls.filter((url) => url === `${SITE}/pt-br/games/league-of-legends`)).toHaveLength(1)
    expect(urls.filter((url) => url === `${SITE}/games/valorant`)).toHaveLength(1)
    // Apex Legends is in the list, but Apex Duplicate, outside it, owns the slug.
    expect(urls).not.toContain(`${SITE}/games/apex-legends`)
    expect(urls).not.toContain(`${SITE}/pt-br/games/apex-legends`)
  })

  it('leaves out delisted games, Listed games outside the popular list and bad slugs', async () => {
    installGamesApi(MIXED_CATALOG)
    const urls = await sitemapUrls()

    for (const slug of ['paladins', 'retired-game', 'stardew-valley', 'community-game']) {
      expect(urls).not.toContain(`${SITE}/games/${slug}`)
    }
    for (const url of urls) {
      expect(url).not.toMatch(/[?#$\s]|%|[A-Z]/)
      expect(url).not.toContain('/squads')
      expect(url).not.toContain('/admin')
      expect(url).not.toContain('/api')
    }
  })

  it('takes no more than 20 games when the API answers a longer list', async () => {
    installGamesApi(MIXED_CATALOG, { ignoreLimit: true })
    const urls = await sitemapUrls()

    // The 21st Listed game by rank, Apex Duplicate, owns its slug but is past the limit.
    expect(urls).not.toContain(`${SITE}/games/apex-legends`)
    expect(urls).not.toContain(`${SITE}/games/stardew-valley`)
    expect(urls).toHaveLength(FIXED_PAGES.length + MIXED_CATALOG_INDEXABLE_SLUGS.length * 2)
  })

  it('reads an older answer without the ownership mark slug by slug, one pair per slug', async () => {
    installGamesApi(MIXED_CATALOG, { legacy: true })
    const urls = await sitemapUrls()

    expect(urls).toContain(`${SITE}/games/counter-strike-2`)
    expect(urls.filter((url) => url === `${SITE}/games/league-of-legends`)).toHaveLength(1)
    expect(urls.filter((url) => url === `${SITE}/games/valorant`)).toHaveLength(1)
    expect(urls).not.toContain(`${SITE}/games/warioware-inc-dot-mega-microgame$`)
  })

  it('never lists a Lobby, the board or admin, whatever slugs the popular list carries', async () => {
    installGamesApi([
      catalogGame(1, { slug: 'squads', name: 'Squads' }, { listed: true, popularity: 3 }),
      catalogGame(2, { slug: 'valorant', name: 'Valorant' }, { listed: true, popularity: 2 }),
    ])
    const urls = await sitemapUrls()

    // A game slugged `squads` gets a Game Page under /games, never the board's own URL.
    expect(urls).toContain(`${SITE}/games/squads`)
    expect(urls.filter((url) => url.startsWith(`${SITE}/squads`))).toEqual([])
  })

  describe('when the popular read fails', () => {
    it.each([
      ['answers 500', () => httpError(500, { error: 'INTERNAL', message: 'Database is down' })],
      [
        'times out',
        () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')),
      ],
      ['cannot connect', () => Promise.reject(new TypeError('fetch failed'))],
      ['breaks the contract', () => httpOk({ totalGames: 1, games: [{ game: { id: 'x' } }] })],
    ])('lists the fixed pages alone when it %s, and logs it', async (_case, answer) => {
      onHttp('GET', '/api/games/popular', answer)

      expect(await sitemap()).toEqual(FIXED_PAGES)
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('Indexable games read failed'),
        expect.any(String)
      )
    })
  })
})
