/**
 * The Game Pages (#211): `/games/<slug>` and `/pt-br/games/<slug>`, one implementation that reads the
 * Listed Game from the API on the server and renders what Squadzr offers for it, in the language of
 * its URL. The API is the mixed catalog of ./games-api, answered as the server answers it.
 */

import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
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
import { getHttpLog, httpError, onHttp } from './http-router'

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

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })

function renderIn(locale: Locale, element: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="UTC">
      <ClockProvider>
        <SessionProvider initialSession={null}>{element}</SessionProvider>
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

function section(heading: string | RegExp): HTMLElement {
  const element = screen.getByRole('heading', { level: 2, name: heading }).closest('section')
  if (!element) throw new Error(`No section for ${String(heading)}`)
  return element
}

/** The facts board, as term → description text. */
function facts(): Record<string, string> {
  const list = document.querySelector('dl')
  if (!list) throw new Error('No facts board')
  return Object.fromEntries(
    [...list.querySelectorAll('dt')].map((term) => [
      term.textContent,
      term.nextElementSibling?.textContent ?? '',
    ])
  )
}

/** The hero's calls, in order, as name → href. */
function calls(): [string, string | null][] {
  const hero = screen.getByRole('heading', { level: 1 }).closest('section')
  if (!hero) throw new Error('No hero')
  return within(hero)
    .getAllByRole('link')
    .filter((link) => link.closest('nav') === null)
    .map((link) => [link.textContent, link.getAttribute('href')])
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
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('Game Page server HTML', () => {
  it('states the game, its facts and the calls in English, with the open squads first', async () => {
    await showGamePage('counter-strike-2')

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Find a squad for Counter-Strike 2'
    )
    expect(
      screen.getByText(/^Counter-Strike 2 is a game for 2–5 players on PC, PS5, and Xbox Series/)
    ).toHaveTextContent(
      'Counter-Strike 2 is a game for 2–5 players on PC, PS5, and Xbox Series, listed on IGDB as ' +
        'Shooter. On Squadzr, a Counter-Strike 2 squad holds 5 players by default, the host ' +
        'included, and the host can set any size from 2 to 40.'
    )
    expect(facts()).toEqual({
      'Open squads now': '1',
      Players: '2–5',
      Platforms: 'PCPS5Xbox Series',
      'Top tags': '#casual#chill#ranked',
    })
    expect(calls()).toEqual([
      ['See Counter-Strike 2 squads', '/squads?search=Counter-Strike%202'],
      ['Create a squad', '/squads?create=1'],
    ])
  })

  it('puts the call to create first when no squad is open, the usual case', async () => {
    await showGamePage('valorant')

    expect(facts()['Open squads now']).toBe('0Be the first to open one')
    expect(calls()).toEqual([
      ['Create a squad', '/squads?create=1'],
      ['See Valorant squads', '/squads?search=Valorant'],
    ])
  })

  it('reuses the landing’s three steps of "How it works"', async () => {
    await showGamePage('valorant')
    const steps = within(section('From login to a full team in 1 minute.'))

    expect(steps.getAllByRole('heading', { level: 3 }).map((step) => step.textContent)).toEqual(
      en.landing.howItWorks.steps.map((step) => step.title)
    )
    for (const step of en.landing.howItWorks.steps) {
      expect(steps.getByText(step.description)).toBeInTheDocument()
    }
  })

  it('answers its three questions in the HTML, none collapsed', async () => {
    const html = await showGamePage('counter-strike-2')
    const questions = within(section('Counter-Strike 2 on Squadzr'))

    expect(questions.getAllByRole('heading', { level: 3 }).map((q) => q.textContent)).toEqual([
      'Is there a Squadzr squad for Counter-Strike 2?',
      'How many players can join a Counter-Strike 2 squad?',
      'Is it free?',
    ])
    expect(
      questions.getByText(
        'Yes, 1 Counter-Strike 2 squad is open right now. Join it from the board or create your own.'
      )
    ).toBeVisible()
    expect(
      questions.getByText(
        'From 2 to 40 players, as the host sets it. A Counter-Strike 2 squad holds 5 players by ' +
          'default, the host included. The Discord link opens to every member when the squad fills.'
      )
    ).toBeVisible()
    expect(
      questions.getByText(
        'Yes, Squadzr is free. It has no paid plans, and you sign in with Discord to join or create ' +
          'a Counter-Strike 2 squad.'
      )
    ).toBeVisible()
    expect(html).not.toContain('hidden="until-found"')
  })

  it('says no squad is open yet when there is none', async () => {
    await showGamePage('valorant')

    expect(
      screen.getByText(
        'Not right now. No Valorant squad is open. Sign in with Discord to create the first one, ' +
          'and it shows up on the board for every player.'
      )
    ).toBeInTheDocument()
  })

  it('states only the facts the catalog has: no platform, no genre, one size', async () => {
    await showGamePage('community-game')

    expect(screen.getByText(/^Community Game is a game for 2 players\./)).toHaveTextContent(
      'Community Game is a game for 2 players. On Squadzr, a Community Game squad holds 2 players ' +
        'by default, the host included, and the host can set any size from 2 to 40.'
    )
    expect(facts()).toEqual({
      'Open squads now': '0Be the first to open one',
      Players: '2',
    })
    expect(document.body).not.toHaveTextContent('IGDB')
  })

  it('lets a long name break anywhere at its own smaller size', async () => {
    await showGamePage('long-game')
    const name = screen.getByText(/^An Unusually Long Game Name/, { selector: 'h1 span' })

    expect(name).toHaveClass('wrap-anywhere', 'text-[clamp(32px,4.2vw,60px)]')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Find a squad for An Unusually Long Game Name for Testing the Formatting of Titles Across Smaller Devices'
    )
  })

  it('links its trail to the landing and its games section, in the page’s language', async () => {
    await showGamePage('valorant')
    const trail = within(screen.getByRole('navigation', { name: 'Breadcrumb' }))

    expect(trail.getByRole('link', { name: 'Squadzr' })).toHaveAttribute('href', '/')
    expect(trail.getByRole('link', { name: 'Games' })).toHaveAttribute('href', '/#jogos')
    expect(trail.getByText('Valorant')).toHaveAttribute('aria-current', 'page')

    await showGamePage('valorant', 'pt-BR')
    const portugueseTrail = within(screen.getByRole('navigation', { name: 'Trilha de navegação' }))
    expect(portugueseTrail.getByRole('link', { name: 'Squadzr' })).toHaveAttribute('href', '/pt-br')
    expect(portugueseTrail.getByRole('link', { name: 'Jogos' })).toHaveAttribute(
      'href',
      '/pt-br#jogos'
    )
    expect(screen.getByRole('link', { name: 'Início do Squadzr' })).toHaveAttribute(
      'href',
      '/pt-br'
    )
  })

  it('renders in Portuguese under /pt-br, from the same page', async () => {
    expect(PortugueseGamePageRoute).toBe(GamePageRoute)
    expect(generatePortugueseMetadata).toBe(generateMetadata)

    await showGamePage('valorant', 'pt-BR')

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Encontre squad para Valorant'
    )
    expect(screen.getByText(/^Valorant é um jogo/)).toHaveTextContent(
      'Valorant é um jogo para 2 a 5 jogadores, disponível em PC, PS5 e Xbox Series, que o IGDB ' +
        'classifica como Shooter e Tactical. No Squadzr, um squad de Valorant tem 5 jogadores por ' +
        'padrão, contando o host, e o host pode escolher qualquer tamanho de 2 a 40.'
    )
    expect(calls()).toEqual([
      ['Criar squad', '/squads?create=1'],
      ['Ver squads de Valorant', '/squads?search=Valorant'],
    ])
    expect(
      screen.getByText(
        'Agora não. Nenhum squad de Valorant está aberto. Entre com o Discord para criar o ' +
          'primeiro, e ele aparece na lista de squads para todo mundo.'
      )
    ).toBeInTheDocument()
  })

  it('renders one JSON-LD script: WebSite, Organization and the trail the page shows', async () => {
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
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Find a squad for League of Legends'
    )
    expect(await generateMetadata(params('league-of-legends'))).not.toHaveProperty('robots')
  })

  it('keeps the page out of the index when the game that owns the slug is outside the popular list', async () => {
    await showGamePage('apex-legends')

    // Apex Legends is popular, but the slug resolves to Apex Duplicate, which ranks 21st.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Find a squad for Apex Duplicate'
    )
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
