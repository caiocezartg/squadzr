/**
 * The sitemap (#207, #209, #211): every fixed public page and the Game Page of every popular game, in
 * both languages, each entry with the alternates of its page. The games come from the API's popular
 * list over a mixed catalog (./test/games-api), so a sitemap that read the wrong list, kept a slug
 * outside the contract or enumerated the catalog fails here.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import sitemap from './sitemap'
import { getHttpLog, httpError, httpOk, onHttp } from '@/test/http-router'
import {
  MIXED_CATALOG,
  MIXED_CATALOG_INDEXABLE_SLUGS,
  catalogGame,
  installGamesApi,
} from '@/test/games-api'

// `connection()` marks a render as a request. The suite renders outside one, so the marker is a no-op here.
vi.mock('next/server', () => ({ connection: () => Promise.resolve() }))

const SITE = 'https://squadzr.app'

/** The two sitemap entries of a public page, English then Portuguese, with the alternates of its page. */
function pageEntries(path: string) {
  const english = `${SITE}${path === '/' ? '' : path}`
  const portuguese = `${SITE}/pt-br${path === '/' ? '' : path}`
  const languages = { en: english, 'pt-BR': portuguese, 'x-default': english }
  return [
    { url: english, alternates: { languages } },
    { url: portuguese, alternates: { languages } },
  ]
}

const FIXED_PAGES = ['/', '/privacy', '/terms'].flatMap(pageEntries)

let consoleError: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('sitemap', () => {
  it('lists the fixed public pages and exactly the popular games, in both languages', async () => {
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

  it('leaves out delisted games, Listed games outside the popular list, bad slugs and duplicates', async () => {
    installGamesApi(MIXED_CATALOG)
    const urls = (await sitemap()).map((entry) => entry.url)

    for (const slug of ['paladins', 'retired-game', 'stardew-valley', 'community-game']) {
      expect(urls).not.toContain(`${SITE}/games/${slug}`)
    }
    expect(urls.filter((url) => url === `${SITE}/games/valorant`)).toHaveLength(1)
    for (const url of urls) {
      expect(url).not.toMatch(/[?#$\s]|%|[A-Z]/)
      expect(url).not.toContain('/squads')
      expect(url).not.toContain('/admin')
      expect(url).not.toContain('/api')
    }
  })

  it('takes no more than 20 games when the API answers a longer list', async () => {
    installGamesApi(MIXED_CATALOG, { ignoreLimit: true })
    const urls = (await sitemap()).map((entry) => entry.url)

    // The 21st Listed game by rank, Stardew Valley, is past the limit.
    expect(urls).not.toContain(`${SITE}/games/stardew-valley`)
    expect(urls).toHaveLength(FIXED_PAGES.length + MIXED_CATALOG_INDEXABLE_SLUGS.length * 2)
  })

  it('never lists a Lobby, the board or admin, whatever slugs the popular list carries', async () => {
    installGamesApi([
      catalogGame(1, { slug: 'squads', name: 'Squads' }, { listed: true, popularity: 3 }),
      catalogGame(2, { slug: 'valorant', name: 'Valorant' }, { listed: true, popularity: 2 }),
    ])
    const urls = (await sitemap()).map((entry) => entry.url)

    // A game slugged `squads` gets a Game Page under /games, never the board's own URL.
    expect(urls).toContain(`${SITE}/games/squads`)
    expect(urls).not.toContain(`${SITE}/squads`)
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
        expect.anything()
      )
    })
  })
})
