/**
 * The Game Pages (#211, #231): `/games/<slug>` and `/pt-br/games/<slug>`, one implementation that reads
 * the Listed Game from the API on the server and renders it in the language of its URL. The API is the
 * mixed catalog of ./games-api, answered as the server answers it. The live column of Open Squads is in
 * game-page-live.spec.tsx.
 */

import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notFound } from 'next/navigation'
import GamePageRoute, { generateMetadata } from '@/app/(public)/games/[slug]/page'
import PortugueseGamePageRoute, {
  generateMetadata as generatePortugueseMetadata,
} from '@/app/(public)/pt-br/games/[slug]/page'
import PublicLayout from '@/app/(public)/layout'
import LegalLayout from '@/app/(legal)/layout'
import { PopularGames } from '@/components/landing/popular-games'
import { MotionProvider } from '@/components/ui/motion-provider'
import { ClockProvider } from '@/hooks/use-clock'
import { SessionProvider } from '@/hooks/use-session'
import type { Locale } from '@/i18n/locales'
import { ApiClientError } from '@/lib/api-contract'
import { loadPopularGames } from '@/lib/server/games'
import en from '@/locales/en.json'
import ptBR from '@/locales/pt-BR.json'
import { MIXED_CATALOG, installGamesApi } from './games-api'
import { createTestQueryClient } from './harness'
import { getHttpLog, httpError, httpOk, onHttp } from './http-router'

const MESSAGES = { en, 'pt-BR': ptBR } as const

// The render locale, which the proxy decided from the URL and the metadata reads on the server.
const request = vi.hoisted(() => ({ locale: 'en' as 'en' | 'pt-BR' }))

vi.mock('next-intl/server', () => ({
  getLocale: () => Promise.resolve(request.locale),
  getTranslations: (namespace?: string) =>
    Promise.resolve(
      createTranslator({
        locale: request.locale,
        messages: MESSAGES[request.locale],
        namespace: namespace as never,
      })
    ),
}))

vi.mock('next/navigation', async () => ({
  ...(await import('./navigation')).nextNavigationMock,
  notFound: vi.fn(() => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404')
  }),
}))

// Each route render gets its own query client, as each request does on the server.
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isServer: true,
}))

// The viewer's cookies come from a request, which the suite does not have.
vi.mock('@/lib/server/viewer', () => ({
  getRequestViewer: async () => ({ cookie: null }),
}))

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })

function renderIn(locale: Locale, element: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="UTC">
      <ClockProvider>
        <SessionProvider initialSession={null}>
          <QueryClientProvider client={createTestQueryClient()}>{element}</QueryClientProvider>
        </SessionProvider>
      </ClockProvider>
    </NextIntlClientProvider>
  )
}

/** Puts the server HTML of the Game Page for `slug` in the document, as the browser has it before any script runs. */
async function showGamePage(slug: string, locale: Locale = 'en'): Promise<string> {
  request.locale = locale
  const route = locale === 'en' ? GamePageRoute : PortugueseGamePageRoute
  const html = renderIn(locale, await route(params(slug)))
  document.body.innerHTML = html
  return html
}

/** A fact's text, with the entries of a list, such as the platform chips, apart. */
function factValue(value: Element | null): string {
  const entries = [...(value?.querySelectorAll('li') ?? [])]
  return entries.length > 0
    ? entries.map((entry) => entry.textContent).join(', ')
    : (value?.textContent ?? '')
}

/** The facts, as term → description text. */
function facts(): Record<string, string> {
  const list = document.querySelector('dl')
  if (!list) throw new Error('No facts')
  return Object.fromEntries(
    [...list.querySelectorAll('dt')].map((term) => [
      term.textContent,
      factValue(term.nextElementSibling),
    ])
  )
}

function parseJsonLd(html: string): Array<Record<string, unknown>> {
  const matches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  expect(matches).toHaveLength(1)
  return (JSON.parse(matches[0]![1]!) as { '@graph': Array<Record<string, unknown>> })['@graph']
}

beforeEach(() => {
  request.locale = 'en'
  vi.mocked(notFound).mockClear()
  installGamesApi(MIXED_CATALOG)
  onHttp('GET', '/api/rooms', () => httpOk({ rooms: [] }))
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('Game Page server HTML', () => {
  it('states the game and every detail an import read, in English', async () => {
    const html = await showGamePage('counter-strike-2')

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Counter-Strike 2')
    expect(
      screen.getByText('Developed by Valve and Hidden Path for PC, PS5, and Xbox Series.')
    ).toBeInTheDocument()
    expect(facts()).toEqual({
      'Release date': 'September 27, 2023',
      Studios: 'Valve, Hidden Path',
      Genre: 'Shooter',
      Perspective: 'First person',
      // A mode the messages do not know keeps IGDB's own name.
      Modes: 'Multiplayer, Co-op, Hot seat',
      Platforms: 'PC, PS5, Xbox Series',
      'Default squad': '5 players',
      Links: 'Official siteSteam',
    })
    expect(html).toContain('September 27, 2023</time>')
  })

  it('states the same details in Portuguese under /pt-br, from the same page', async () => {
    expect(PortugueseGamePageRoute).toBe(GamePageRoute)
    expect(generatePortugueseMetadata).toBe(generateMetadata)

    await showGamePage('counter-strike-2', 'pt-BR')

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Counter-Strike 2')
    expect(
      screen.getByText('Desenvolvido por Valve e Hidden Path para PC, PS5 e Xbox Series.')
    ).toBeInTheDocument()
    expect(facts()).toEqual({
      Lançamento: '27 de setembro de 2023',
      Estúdios: 'Valve, Hidden Path',
      Gênero: 'Shooter',
      Câmera: 'Primeira pessoa',
      Modos: 'Multiplayer, Cooperativo, Hot seat',
      Plataformas: 'PC, PS5, Xbox Series',
      'Squad padrão': '5 jogadores',
      Links: 'Site oficialSteam',
    })
  })

  it.each(['en', 'pt-BR'] as const)(
    'shows IGDB’s English summary, marked as English, in its paragraphs (%s)',
    async (locale) => {
      await showGamePage('counter-strike-2', locale)
      const summary = screen.getByText('The first paragraph of the summary.').parentElement!

      expect(summary).toHaveAttribute('lang', 'en')
      expect([...summary.children].map((paragraph) => paragraph.textContent)).toEqual([
        'The first paragraph of the summary.',
        'The second one.',
        'The third one.',
      ])
    }
  )

  it('shows the first image at once, with a thumbnail for each of the first five', async () => {
    const html = await showGamePage('counter-strike-2')

    expect(screen.getByRole('img', { name: 'Counter-Strike 2, image 1 of 5' })).toHaveAttribute(
      'src',
      'https://images.squadzr.test/large/1.jpg'
    )
    const thumbnails = within(screen.getByRole('group', { name: 'Images of Counter-Strike 2' }))
    expect(thumbnails.getAllByRole('button')).toHaveLength(5)
    expect(thumbnails.getByRole('button', { name: 'Image 1 of 5' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('button', { name: 'Watch trailer' })).toBeInTheDocument()
    expect(html).not.toMatch(/youtube|ytimg/i)
  })

  it.each([
    ['en', '/games'],
    ['pt-BR', '/pt-br/games'],
  ] as const)(
    'links the cover of each similar game to its page, named (%s)',
    async (locale, prefix) => {
      await showGamePage('counter-strike-2', locale)
      const similar = within(
        screen.getByRole('region', { name: locale === 'en' ? 'Similar games' : 'Jogos parecidos' })
      )

      expect(
        similar
          .getAllByRole('link')
          .map((link) => [
            within(link).getByRole('img').getAttribute('alt'),
            link.getAttribute('href'),
          ])
      ).toEqual([
        ['Valorant', `${prefix}/valorant`],
        ['Stardew', `${prefix}/stardew-valley`],
      ])
    }
  )

  it('links the official site and Steam in a new tab', async () => {
    await showGamePage('counter-strike-2')

    for (const [name, href] of [
      ['Official site', 'https://www.counter-strike.net'],
      ['Steam', 'https://store.steampowered.com/app/730'],
    ] as const) {
      const link = screen.getByRole('link', { name })
      expect(link).toHaveAttribute('href', href)
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noreferrer')
    }
  })

  it('leaves out every row and section an import found no data for', async () => {
    await showGamePage('valorant')

    // No studio: the line names the platforms alone.
    expect(screen.getByText('For PC, PS5, and Xbox Series.')).toBeInTheDocument()
    expect(facts()).toEqual({
      Genres: 'Shooter, Tactical',
      Mode: 'Multiplayer',
      Platforms: 'PC, PS5, Xbox Series',
      'Default squad': '5 players',
    })
    expect(document.querySelector('main [lang]')).toBeNull()
    expect(screen.queryByText('Similar games')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Watch trailer' })).not.toBeInTheDocument()
    // One image has nothing to switch to.
    expect(screen.getByRole('img', { name: 'Valorant, image 1 of 1' })).toBeInTheDocument()
    expect(within(screen.getByRole('main')).queryByRole('group')).not.toBeInTheDocument()
  })

  it('shows the cover in the player and what the catalog knows for a game no import detailed', async () => {
    await showGamePage('stardew-valley')

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Stardew Valley')
    expect(screen.getByText('For PC, PS5, and Xbox Series.')).toBeInTheDocument()
    // Once: the player shows it, so the name does not repeat it.
    expect(screen.getAllByRole('img', { name: 'Stardew Valley cover' })).toHaveLength(1)
    expect(within(screen.getByRole('main')).queryByRole('group')).not.toBeInTheDocument()
    expect(facts()).toEqual({
      Genre: 'Shooter',
      Platforms: 'PC, PS5, Xbox Series',
      'Default squad': '4 players',
    })
  })

  it('has no line under the name of a game with no studio and no platform', async () => {
    await showGamePage('community-game')

    expect(screen.getByRole('heading', { level: 1 }).parentElement!.children).toHaveLength(1)
    expect(facts()).toEqual({ 'Default squad': '2 players' })
  })

  it('prints a long name whole, and lets it break anywhere', async () => {
    await showGamePage('long-game')
    const name = screen.getByRole('heading', { level: 1 })

    expect(name.textContent).toBe(
      'An Unusually Long Game Name for Testing the Formatting of Titles Across Smaller Devices'
    )
    expect(name).toHaveClass('wrap-anywhere')
    expect(name.className).not.toMatch(/truncate|line-clamp|overflow-hidden/)
  })

  it.each([
    ['en', 'Create squad'],
    ['pt-BR', 'Criar squad'],
  ] as const)(
    'links its one call to the create dialog with this game (%s)',
    async (locale, name) => {
      await showGamePage('valorant', locale)

      expect(screen.getByRole('link', { name })).toHaveAttribute(
        'href',
        '/squads?create=1&game=valorant'
      )
    }
  )

  it('has the logo, the language switch and the sign-in in its header, and no trail', async () => {
    await showGamePage('valorant', 'pt-BR')
    const header = within(screen.getByRole('banner'))

    expect(header.getByRole('link', { name: 'Início do Squadzr' })).toHaveAttribute(
      'href',
      '/pt-br'
    )
    expect(header.getByRole('button', { name: 'Entrar com Discord' })).toBeInTheDocument()
    expect(header.getByRole('group', { name: 'Idioma' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('renders one JSON-LD script: WebSite, Organization and the page’s trail', async () => {
    const graph = parseJsonLd(await showGamePage('valorant'))

    expect(graph.map((node) => node['@type'])).toEqual([
      'WebSite',
      'Organization',
      'BreadcrumbList',
    ])
    expect(graph[2]).toEqual({
      '@type': 'BreadcrumbList',
      '@id': 'https://squadzr.app/games/valorant#breadcrumb',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Squadzr', item: 'https://squadzr.app' },
        { '@type': 'ListItem', position: 2, name: 'Games', item: 'https://squadzr.app/#jogos' },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'Valorant',
          item: 'https://squadzr.app/games/valorant',
        },
      ],
    })

    const portuguese = parseJsonLd(await showGamePage('valorant', 'pt-BR'))
    expect(portuguese[0]).toMatchObject({ '@type': 'WebSite', inLanguage: 'pt-BR' })
    expect(portuguese[2]).toMatchObject({
      itemListElement: [
        { name: 'Squadzr', item: 'https://squadzr.app/pt-br' },
        { name: 'Jogos', item: 'https://squadzr.app/pt-br#jogos' },
        { name: 'Valorant', item: 'https://squadzr.app/pt-br/games/valorant' },
      ],
    })
  })

  it('sits in the public layout, which adds the landing’s footer, in either language', async () => {
    expect(PublicLayout).toBe(LegalLayout)

    for (const locale of ['en', 'pt-BR'] as const) {
      // The layout is async: it reads the request's language for LocaleSync.
      request.locale = locale
      const page = await GamePageRoute(params('valorant'))
      document.body.innerHTML = renderIn(locale, await PublicLayout({ children: page }))

      expect(screen.getByRole('banner')).toBeInTheDocument()
      expect(screen.getByRole('main')).toBeInTheDocument()
      expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    }
  })
})

describe('Game Pages of a shared slug', () => {
  it('shows the game the slug resolves to, and indexes it when that game owns it in the popular list', async () => {
    await showGamePage('league-of-legends')

    // League Duplicate ranks above it in the popular list, but League of Legends owns the slug.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('League of Legends')
    expect(await generateMetadata(params('league-of-legends'))).not.toHaveProperty('robots')
  })

  it('keeps the page out of the index when the game that owns the slug is outside the popular list', async () => {
    await showGamePage('apex-legends')

    // Apex Legends is popular, but the slug resolves to Apex Duplicate, which ranks 21st.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Apex Duplicate')
    expect((await generateMetadata(params('apex-legends'))).robots).toEqual({
      index: false,
      follow: true,
    })
  })

  it.each([
    ['en', '/games'],
    ['pt-BR', '/pt-br/games'],
  ] as const)(
    'links only the games that own their page to it on the landing (%s)',
    async (locale, prefix) => {
      const { games } = await loadPopularGames()
      document.body.innerHTML = renderIn(
        locale,
        <MotionProvider>
          <PopularGames games={games} />
        </MotionProvider>
      )
      const towers = screen
        .getAllByRole('link')
        .map((link) => [
          link.getAttribute('aria-label')?.split(',')[0]?.split(':')[0],
          link.getAttribute('href'),
        ])

      expect(towers).toEqual([
        ['League Duplicate', '/squads?search=League%20Duplicate'],
        ['Counter-Strike 2', `${prefix}/counter-strike-2`],
        ['League of Legends', `${prefix}/league-of-legends`],
        ['Valorant', `${prefix}/valorant`],
        ['Valorant (older entry)', '/squads?search=Valorant%20(older%20entry)'],
        ['Apex Legends', '/squads?search=Apex%20Legends'],
        ['WarioWare', '/squads?search=WarioWare%2C%20Inc.%3A%20Mega%20Microgame%24!'],
        ['Query Game', '/squads?search=Query%20Game'],
      ])
    }
  )
})

describe('Game Page status', () => {
  it.each(['unknown', 'paladins', 'retired-game'])(
    'answers the app’s 404 for %s, which names no Listed Game, page and metadata',
    async (slug) => {
      await expect(GamePageRoute(params(slug))).rejects.toThrow('404')
      await expect(generateMetadata(params(slug))).rejects.toThrow('404')
      expect(notFound).toHaveBeenCalled()
      expect(getHttpLog().map((call) => call.path)).toContain(`/api/games/slug/${slug}`)
    }
  )

  it.each(['Valorant', 'warioware-inc-dot-mega-microgame$', ' valorant ', 'valorant?ref=x', ''])(
    'answers 404 for the slug %j, outside the contract, without asking the API',
    async (slug) => {
      await expect(GamePageRoute(params(slug))).rejects.toThrow('404')
      await expect(generateMetadata(params(slug))).rejects.toThrow('404')
      expect(getHttpLog()).toEqual([])
    }
  )

  it('throws the API error, never a 404, when the read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    onHttp('GET', '/api/games/slug/:slug', () =>
      httpError(503, { error: 'UNAVAILABLE', message: 'Database is down' })
    )

    await expect(GamePageRoute(params('valorant'))).rejects.toBeInstanceOf(ApiClientError)
    await expect(generateMetadata(params('valorant'))).rejects.toMatchObject({ status: 503 })
    expect(notFound).not.toHaveBeenCalled()
  })

  it('throws, never a 404, when the read times out', async () => {
    onHttp('GET', '/api/games/slug/:slug', () =>
      Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'))
    )

    await expect(GamePageRoute(params('valorant'))).rejects.toMatchObject({ name: 'TimeoutError' })
    expect(notFound).not.toHaveBeenCalled()
  })
})

describe('Game Page metadata', () => {
  it('titles and describes a popular game’s page from its facts, indexable, with its alternates', async () => {
    const metadata = await generateMetadata(params('counter-strike-2'))

    expect(metadata).toMatchObject({
      title: 'Counter-Strike 2 squads – find players',
      description:
        'Find Counter-Strike 2 players on Squadzr. Counter-Strike 2 is a game for 2–5 players on ' +
        'PC, PS5, and Xbox Series. Join an open squad or create your own with Discord. Free.',
      alternates: {
        canonical: 'https://squadzr.app/games/counter-strike-2',
        languages: {
          en: 'https://squadzr.app/games/counter-strike-2',
          'pt-BR': 'https://squadzr.app/pt-br/games/counter-strike-2',
          'x-default': 'https://squadzr.app/games/counter-strike-2',
        },
      },
      openGraph: { url: 'https://squadzr.app/games/counter-strike-2', locale: 'en_US' },
    })
    expect(metadata).not.toHaveProperty('robots')
  })

  it('titles and describes the page in Portuguese under /pt-br', async () => {
    request.locale = 'pt-BR'
    const metadata = await generatePortugueseMetadata(params('valorant'))

    expect(metadata).toMatchObject({
      title: 'Squads de Valorant – ache jogadores',
      description:
        'Ache jogadores de Valorant no Squadzr. Valorant é um jogo para 2 a 5 jogadores, ' +
        'disponível em PC, PS5 e Xbox Series. Entre em um squad aberto ou crie o seu com o ' +
        'Discord. Grátis.',
      alternates: { canonical: 'https://squadzr.app/pt-br/games/valorant' },
      openGraph: { url: 'https://squadzr.app/pt-br/games/valorant', locale: 'pt_BR' },
    })
    expect(metadata).not.toHaveProperty('robots')
  })

  it.each(['stardew-valley', 'community-game', 'long-game'])(
    'keeps %s, Listed but outside the popular list, out of the index with its links followed',
    async (slug) => {
      const metadata = await generateMetadata(params(slug))

      expect(metadata.robots).toEqual({ index: false, follow: true })
      expect(metadata.alternates).toMatchObject({ canonical: `https://squadzr.app/games/${slug}` })
    }
  )

  it('reads the popular list with its limit of 20 to decide', async () => {
    await generateMetadata(params('valorant'))

    const popular = getHttpLog().filter((call) => call.path === '/api/games/popular')
    expect(popular.map((call) => call.query.get('limit'))).toEqual(['20'])
  })

  it.each([
    ['answers 500', () => httpError(500, { error: 'INTERNAL', message: 'Database is down' })],
    [
      'times out',
      () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')),
    ],
    ['breaks the contract', () => ({ status: 200, body: { games: 'nope' } })],
  ])(
    'keeps the page out of the index, and logs it, when the popular read %s',
    async (_case, answer) => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      onHttp('GET', '/api/games/popular', answer)

      const metadata = await generateMetadata(params('counter-strike-2'))

      expect(metadata.robots).toEqual({ index: false, follow: true })
      expect(metadata.title).toBe('Counter-Strike 2 squads – find players')
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('Indexable games read failed'),
        expect.anything()
      )
      // The page itself still renders from its own read.
      await expect(showGamePage('counter-strike-2')).resolves.toContain('Counter-Strike 2')
    }
  )
})
