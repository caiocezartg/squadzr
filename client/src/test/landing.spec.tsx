/**
 * The landing on the App Router (CCC-77, CCC-115). The page renders on the server: its navigation,
 * headline, copy, calls to action, the hero's squad, the popular games' towers, "How it works", the
 * FAQ, the closing call and the footer are in the server HTML (CCC-116, CCC-117).
 */

import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionDto } from '@squadzr/schemas'
import { NextIntlClientProvider } from 'next-intl'
import LandingPage, { generateMetadata } from '@/app/(landing)/page'
import PortugueseLandingPage, {
  generateMetadata as generatePortugueseMetadata,
} from '@/app/(landing)/pt-br/page'
import { NARROW_QUERY } from '@/components/ds/use-media-query'
import { FAQSection } from '@/components/landing/faq-section'
import { HowItWorks } from '@/components/landing/how-it-works'
import { stepAt } from '@/components/landing/how-it-works-stage'
import { PopularGames } from '@/components/landing/popular-games'
import { WIDE_QUERY } from '@/components/layout/wide-query'
import { MotionProvider } from '@/components/ui/motion-provider'
import { mockMediaQuery } from './media-query'
import type { PopularGame } from '@/types'
import { gameLol, popularGames } from './fixtures'
import en from '@/locales/en.json'
import ptBR from '@/locales/pt-BR.json'
import { httpOk, onHttp } from './http-router'
import { EnglishIntlProvider } from './intl'
import { fakeSession, signInAsFakeUser } from './stubs'

// `connection()` marks a render as a request. The suite renders outside one, so the marker is a no-op here.
vi.mock('next/server', () => ({ connection: () => Promise.resolve() }))

// The render locale, which the proxy decided from the URL and the metadata reads on the server.
const request = vi.hoisted(() => ({ locale: 'en' as 'en' | 'pt-BR' }))
vi.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve(request.locale) }))

const SRC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const LANDING_ROUTE_DIR = join(SRC_DIR, 'app/(landing)')

/** The landing as the server renders it for `session`, in the English messages the suite uses. */
async function landingHtml(session: SessionDto | null = null): Promise<string> {
  const page = await LandingPage()
  return renderToStaticMarkup(<EnglishIntlProvider session={session}>{page}</EnglishIntlProvider>)
}

/** Puts the server HTML in the document, as the browser has it before any script runs. */
async function showServerHtml(session: SessionDto | null = null): Promise<void> {
  document.body.innerHTML = await landingHtml(session)
}

/** The hero's own calls to action: the section that carries the headline. */
function hero(): HTMLElement {
  const section = screen.getByRole('heading', { level: 1 }).closest('section')
  if (!section) throw new Error('The headline is not in a section')
  return section
}

beforeEach(() => {
  onHttp('GET', '/api/games/popular', () => httpOk(popularGames))
})

afterEach(() => {
  document.body.innerHTML = ''
  cleanup()
  vi.restoreAllMocks()
})

describe('landing server HTML', () => {
  it('renders the headline and the one sentence that says what the product is for', async () => {
    await showServerHtml()

    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(
      'Stop playing solo Build your squad'
    )
    // The sentence leans on its last words.
    const fullTeam = screen.getByText('full team', { selector: 'strong' })
    expect(fullTeam.closest('p')).toHaveTextContent(
      'Find people who play the same game as you and drop into the match with a full team.'
    )
  })

  it('renders the headline without a hidden entrance state', async () => {
    const html = await landingHtml()
    const headingOpenTag = html.match(/<h1[^>]*>/)?.[0]

    expect(headingOpenTag).toBeDefined()
    expect(headingOpenTag).not.toContain('opacity')
  })

  it('has no games badge, however many games the catalog has', async () => {
    await showServerHtml()

    expect(screen.queryByText(/SQUADS OPEN NOW/)).not.toBeInTheDocument()
    expect(screen.queryByText(/42 GAMES/)).not.toBeInTheDocument()
  })

  it('renders a tower per popular game, the first one open, each linking to its Game Page', async () => {
    await showServerHtml()
    // The hero carousel names games of its own, so the games are read in their section.
    const games = within(document.getElementById('jogos') as HTMLElement)
    const lol = games.getByRole('link', { name: 'League of Legends, MOBA: find a squad' })
    const cs2 = games.getByRole('link', { name: 'Counter-Strike 2, Shooter: find a squad' })

    expect(games.getByRole('heading', { level: 2 })).toHaveTextContent(
      'From 2v2 to a 40-player raid.'
    )
    expect(lol).toHaveAttribute('href', '/games/lol')
    expect(cs2).toHaveAttribute('href', '/games/cs2')
    expect(lol).toHaveAttribute('data-open', 'true')
    expect(cs2).toHaveAttribute('data-open', 'false')
  })

  it('links a tower to the Game Page in the landing’s language, and a slug outside the contract to the board', () => {
    const wario: PopularGame = {
      game: {
        ...gameLol,
        id: '33333333-3333-4333-8333-333333333333',
        slug: 'warioware-inc-dot-mega-microgame$',
        name: 'WarioWare, Inc.: Mega Microgame$!',
        genres: [],
      },
      openSquadCount: 0,
      topTags: [],
    }
    document.body.innerHTML = renderToStaticMarkup(
      <NextIntlClientProvider locale="pt-BR" messages={ptBR}>
        <MotionProvider>
          <PopularGames games={[...popularGames.games, wario]} />
        </MotionProvider>
      </NextIntlClientProvider>
    )

    expect(
      screen.getByRole('link', { name: 'League of Legends, MOBA: encontrar squad' })
    ).toHaveAttribute('href', '/pt-br/games/lol')
    expect(
      screen.getByRole('link', { name: 'WarioWare, Inc.: Mega Microgame$!: ver os squads' })
    ).toHaveAttribute('href', '/squads?search=WarioWare%2C%20Inc.%3A%20Mega%20Microgame%24!')
  })

  it('renders the eight FAQ items as collapsed accordion triggers with answers in the server HTML', async () => {
    await showServerHtml()
    const faq = within(document.getElementById('faq') as HTMLElement)
    const triggers = faq.getAllByRole('button')
    const panels = document.querySelectorAll('#faq [role="region"][aria-labelledby]')

    expect(faq.getByRole('heading', { level: 2 })).toHaveTextContent('Got questions?')
    expect(triggers).toHaveLength(8)
    expect(triggers[0]).toHaveTextContent('Is Squadzr free?')
    for (const trigger of triggers) expect(trigger).toHaveAttribute('aria-expanded', 'false')

    expect(panels).toHaveLength(8)
    for (const panel of panels) expect(panel).toHaveAttribute('hidden')
    for (const item of en.landing.faq.items) {
      expect(faq.getByText(item.answer)).toBeInTheDocument()
    }
  })

  it('mounts closed FAQ panels with hidden="until-found" and toggles them open on click', () => {
    render(
      <EnglishIntlProvider>
        <FAQSection />
      </EnglishIntlProvider>
    )

    const triggers = screen.getAllByRole('button')
    const panels = document.querySelectorAll('#faq [role="region"][aria-labelledby]')

    expect(panels).toHaveLength(8)
    for (const panel of panels) expect(panel).toHaveAttribute('hidden', 'until-found')

    fireEvent.click(triggers[0]!)
    expect(triggers[0]).toHaveAttribute('aria-expanded', 'true')
    expect(panels[0]).not.toHaveAttribute('hidden')
  })

  it('renders one JSON-LD script with WebSite, Organization, WebApplication and the locale FAQ entries', async () => {
    await showServerHtml()
    const scripts = document.querySelectorAll('script[type="application/ld+json"]')

    expect(scripts).toHaveLength(1)
    const raw = scripts[0]?.textContent ?? ''
    expect(raw).not.toContain('<')

    const parsed = JSON.parse(raw) as {
      '@context': string
      '@graph': Array<Record<string, unknown>>
    }
    expect(parsed['@context']).toBe('https://schema.org')
    expect(parsed['@graph'].map((node) => node['@type'])).toEqual([
      'WebSite',
      'Organization',
      'WebApplication',
      'FAQPage',
    ])

    const faqPage = parsed['@graph'].find((node) => node['@type'] === 'FAQPage') as {
      mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }>
    }
    expect(faqPage.mainEntity).toEqual(
      en.landing.faq.items.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      }))
    )
  })

  it('ends with the call to explore squads', async () => {
    await showServerHtml()
    const heading = screen.getByRole('heading', {
      level: 2,
      name: "There's a slot waiting for you.",
    })
    const cta = within(heading.closest('section') as HTMLElement)

    expect(cta.getByRole('link', { name: 'Explore squads' })).toHaveAttribute('href', '/squads')
  })

  it('points the navigation at the board and at the sections of the page', async () => {
    await showServerHtml()
    const nav = screen.getByRole('navigation', { name: 'Main' })

    expect(within(nav).getByRole('link', { name: 'Squads' })).toHaveAttribute('href', '/squads')
    expect(within(nav).getByRole('link', { name: 'Games' })).toHaveAttribute('href', '#jogos')
    expect(within(nav).getByRole('link', { name: 'How it works' })).toHaveAttribute(
      'href',
      '#como-funciona'
    )
    expect(within(nav).getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '#faq')
    for (const id of ['jogos', 'como-funciona', 'faq']) {
      expect(document.getElementById(id)).toBeInTheDocument()
    }
  })

  it('offers a signed-out viewer both hero actions, and the sign-in in the nav', async () => {
    await showServerHtml(null)
    const banner = screen.getByRole('banner')

    expect(within(banner).getByRole('button', { name: 'Sign in with Discord' })).toBeInTheDocument()
    expect(within(banner).queryByRole('link', { name: 'Go to board' })).not.toBeInTheDocument()
    expect(within(hero()).getByRole('link', { name: 'Explore squads' })).toHaveAttribute(
      'href',
      '/squads'
    )
    expect(within(hero()).getByRole('link', { name: 'Create squad' })).toHaveAttribute(
      'href',
      '/squads?create=1'
    )
  })

  it('offers a signed-in viewer both hero actions, and the board in the nav', async () => {
    signInAsFakeUser()
    await showServerHtml(fakeSession())
    const banner = screen.getByRole('banner')

    expect(within(banner).getByRole('link', { name: 'Go to board' })).toHaveAttribute(
      'href',
      '/squads'
    )
    expect(screen.queryByRole('button', { name: 'Sign in with Discord' })).not.toBeInTheDocument()
    expect(within(hero()).getByRole('link', { name: 'Explore squads' })).toHaveAttribute(
      'href',
      '/squads'
    )
    expect(within(hero()).getByRole('link', { name: 'Create squad' })).toHaveAttribute(
      'href',
      '/squads?create=1'
    )
  })

  it('keeps the hero squad and the solo life out of the accessibility tree, and has no code field', async () => {
    await showServerHtml()
    const section = within(hero())
    const heading = section.getByRole('heading', { level: 1 })

    // The struck word is read once via sr-only, while each animated letter is aria-hidden.
    const srOnlySolo = section.getAllByText('solo')
    expect(srOnlySolo).toHaveLength(1)
    expect(srOnlySolo[0]).toHaveClass('sr-only')
    const struckContainer = srOnlySolo[0]!.parentElement as HTMLElement
    const hiddenLetters = [...struckContainer.querySelectorAll('span[aria-hidden="true"]')]
      .map((el) => el.textContent)
      .filter((text) => text !== '')
    expect(hiddenLetters).toEqual(['s', 'o', 'l', 'o'])
    expect(heading).toHaveAccessibleName('Stop playing solo Build your squad')

    for (const decoration of ['solo queue', 'duo invite', 'YOU', 'mia.f', 'luiza']) {
      expect(section.getByText(decoration).closest('[aria-hidden="true"]')).not.toBeNull()
    }
    expect(screen.queryByLabelText('Have a code?')).not.toBeInTheDocument()
  })

  it('credits IGDB in the footer, next to the product and help links', async () => {
    await showServerHtml()
    const footer = screen.getByRole('contentinfo')
    const links = within(within(footer).getByRole('navigation', { name: 'Footer' }))

    expect(within(footer).getByRole('link', { name: 'game data by IGDB' })).toHaveAttribute(
      'href',
      'https://www.igdb.com'
    )
    expect(links.getByRole('link', { name: 'Explore squads' })).toHaveAttribute('href', '/squads')
    expect(links.getByRole('link', { name: 'Create squad' })).toHaveAttribute(
      'href',
      '/squads?create=1'
    )
    expect(links.getByRole('link', { name: 'How it works' })).toHaveAttribute(
      'href',
      '/#como-funciona'
    )
    expect(links.getByRole('link', { name: 'Frequently asked questions' })).toHaveAttribute(
      'href',
      '/#faq'
    )
    expect(links.getByRole('link', { name: 'Available games' })).toHaveAttribute('href', '/#jogos')
    expect(within(footer).getByText(/^© \d{4} Squadzr/)).toBeInTheDocument()
  })
})

describe('landing games section', () => {
  /** The open tower's timer line ends. jsdom leaves `animationName` out of the event, so it is set here. */
  function runOutTimer(tower: HTMLElement) {
    const event = createEvent.animationEnd(tower)
    Object.defineProperty(event, 'animationName', { value: 'tower-progress' })
    fireEvent(tower, event)
  }

  /** `count` games of their own, named "Game 0", "Game 1"… */
  function manyGames(count: number): PopularGame[] {
    return Array.from({ length: count }, (_, index) => ({
      ...popularGames.games[0]!,
      game: { ...gameLol, id: `game-${index}`, name: `Game ${index}` },
    }))
  }

  /** The towers of `manyGames`, in order. */
  function towers(): HTMLElement[] {
    return screen.getAllByRole('link', { name: /^Game \d+, MOBA/ })
  }

  /** The open tower's timer line, if it has one. */
  function timer(): HTMLElement | null {
    return document.querySelector('[data-timer]')
  }

  /** Answers the media queries in `matching` as matched, and every other one as not. */
  function matchOnly(...matching: string[]) {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: matching.includes(query),
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList
    )
  }

  /** A mouse moving over `tower`. jsdom has no PointerEvent, so the fields are set here. */
  function moveMouseOver(tower: HTMLElement) {
    const event = createEvent.pointerMove(tower)
    Object.defineProperties(event, {
      pointerType: { value: 'mouse' },
      movementX: { value: 4 },
      movementY: { value: 0 },
    })
    fireEvent(tower, event)
  }

  /**
   * A pointer of `pointerType` coming over the row or leaving it: React reads enter and leave from
   * `pointerover` and `pointerout`. jsdom has no PointerEvent, so the type is set here.
   */
  function pointer(row: HTMLElement, move: 'over' | 'out', pointerType: 'mouse' | 'touch') {
    const event = move === 'over' ? createEvent.pointerOver(row) : createEvent.pointerOut(row)
    Object.defineProperty(event, 'pointerType', { value: pointerType })
    fireEvent(row, event)
  }

  // The suite's observer never reports; this one says the row is on screen, or not, as it observes.
  const OriginalObserver = window.IntersectionObserver
  let rowOnScreen = true
  beforeEach(() => {
    rowOnScreen = true
    window.IntersectionObserver = class {
      constructor(private readonly report: IntersectionObserverCallback) {}
      observe() {
        this.report(
          [{ isIntersecting: rowOnScreen } as IntersectionObserverEntry],
          this as unknown as IntersectionObserver
        )
      }
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return []
      }
    } as unknown as typeof IntersectionObserver
  })
  afterEach(() => {
    window.IntersectionObserver = OriginalObserver
  })

  function renderGames(games: readonly PopularGame[] = popularGames.games) {
    render(
      <EnglishIntlProvider>
        <PopularGames games={games} />
      </EnglishIntlProvider>
    )
    return screen.getByRole('list', { name: 'Popular games' })
  }

  /** The towers of the fixture's two games. */
  function fixtureTowers() {
    return {
      lol: screen.getByRole('link', { name: 'League of Legends, MOBA: find a squad' }),
      cs2: screen.getByRole('link', { name: 'Counter-Strike 2, Shooter: find a squad' }),
    }
  }

  it.each([
    { width: 'narrow', matching: [NARROW_QUERY, '(max-width: 1023px)'], last: 2 },
    { width: 'medium', matching: ['(max-width: 1023px)'], last: 5 },
    { width: 'wide', matching: [], last: 7 },
  ])('passes from the last tower a $width window shows back to the first', ({ matching, last }) => {
    matchOnly(...matching)
    renderGames(manyGames(9))
    const all = towers()

    act(() => all[last]!.focus())
    act(() => all[last]!.blur())
    runOutTimer(all[last]!)

    expect(all[0]).toHaveAttribute('data-open', 'true')
  })

  it('hides each tower at the widths that do not count it', () => {
    renderGames(manyGames(9))
    const slots = towers().map((tower) => tower.parentElement as HTMLElement)

    for (const slot of slots.slice(0, 3)) expect(slot.className).not.toMatch(/hidden/)
    for (const slot of slots.slice(3, 6)) expect(slot).toHaveClass('max-sm:hidden')
    for (const slot of slots.slice(6, 8)) expect(slot).toHaveClass('max-lg:hidden')
    expect(slots[8]).toHaveClass('hidden')
  })

  it('holds the timer while a mouse is over the row, and not after a touch', () => {
    const row = renderGames()
    expect(timer()).toHaveStyle({ animationPlayState: 'running' })

    pointer(row, 'over', 'touch')
    expect(timer()).toHaveStyle({ animationPlayState: 'running' })

    pointer(row, 'over', 'mouse')
    expect(timer()).toHaveStyle({ animationPlayState: 'paused' })

    pointer(row, 'out', 'mouse')
    expect(timer()).toHaveStyle({ animationPlayState: 'running' })
  })

  it('holds the timer while a tower has focus, and while the row is off screen', () => {
    renderGames()
    const { cs2 } = fixtureTowers()

    act(() => cs2.focus())
    expect(timer()).toHaveStyle({ animationPlayState: 'paused' })

    act(() => cs2.blur())
    expect(timer()).toHaveStyle({ animationPlayState: 'running' })

    cleanup()
    rowOnScreen = false
    renderGames()
    expect(timer()).toHaveStyle({ animationPlayState: 'paused' })
  })

  it('opens a tower under a moving mouse only once the row has settled', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
    renderGames()
    const { cs2 } = fixtureTowers()

    moveMouseOver(cs2)
    expect(cs2).toHaveAttribute('data-open', 'false')

    now.mockReturnValue(1600)
    moveMouseOver(cs2)
    expect(cs2).toHaveAttribute('data-open', 'true')
  })

  it('runs the timer line only with motion, and starts it empty until the animation fills it', () => {
    renderGames()

    // The line is empty until the animation fills it, whatever the animation's fill mode. A
    // `scale-x-0` would set `scale`, which multiplies with the keyframes' transform and hides it.
    expect(timer()).toHaveClass(
      'motion-safe:animate-tower-progress',
      'motion-reduce:hidden',
      '[transform:scaleX(0)]'
    )
    expect(timer()?.className).not.toMatch(/scale-x-/)
  })

  it('gives a lone tower no timer, as there is no other tower to pass to', () => {
    renderGames(manyGames(1))

    expect(towers()[0]).toHaveAttribute('data-open', 'true')
    expect(timer()).not.toBeInTheDocument()
  })

  it('opens the tower that takes focus', () => {
    renderGames()
    const { lol, cs2 } = fixtureTowers()

    act(() => cs2.focus())

    expect(cs2).toHaveAttribute('data-open', 'true')
    expect(lol).toHaveAttribute('data-open', 'false')
  })

  it('opens the next tower when the open one has had its time, and the first after the last', () => {
    renderGames()
    const { lol, cs2 } = fixtureTowers()

    runOutTimer(lol)
    expect(cs2).toHaveAttribute('data-open', 'true')

    runOutTimer(cs2)
    expect(lol).toHaveAttribute('data-open', 'true')
  })
})

describe('landing how it works', () => {
  const STEP_TITLES = ['Sign in with Discord', 'Find or create a squad', 'Close the team and play']
  const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

  /** Answers the media queries in `matching` as matched, and every other one as not. */
  function matchOnly(...matching: string[]) {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: matching.includes(query),
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList
    )
  }

  function renderHowItWorks() {
    render(
      <EnglishIntlProvider>
        <MotionProvider>
          <HowItWorks />
        </MotionProvider>
      </EnglishIntlProvider>
    )
    return document.getElementById('como-funciona') as HTMLElement
  }

  /** The layouts the section has mounted: the sticky stage, the stacked cards, or both. */
  function layouts(section: HTMLElement) {
    return [...section.querySelectorAll('[data-layout]')].map((node) =>
      node.getAttribute('data-layout')
    )
  }

  /** The element of one layout. */
  function layoutOf(section: HTMLElement, name: 'sticky' | 'stacked') {
    return section.querySelector(`[data-layout="${name}"]`) as HTMLElement
  }

  /** The steps as a list reads them, by their titles: the section's only list, or the one in `root`. */
  function stepTitles(root: HTMLElement) {
    const list = root.tagName === 'OL' ? root : within(root).getByRole('list')
    return within(list)
      .getAllByRole('listitem')
      .map((item) => within(item).getByRole('heading', { level: 3 }).textContent)
  }

  /** The element that shows or hides with a mockup beat, around `text`. */
  function beatOf(section: HTMLElement, text: string) {
    const element = within(section).getByText(text)
    return element.closest('[data-shown]') ?? element
  }

  /**
   * The mockups' last beat: signed in with the call to explore up, the Valorant squad joined, and the team complete
   * with the Discord invite unlocked.
   */
  function expectFinalMockups(section: HTMLElement) {
    expect(beatOf(section, 'Explore squads')).toHaveAttribute('data-shown')
    expect(beatOf(section, "You're in")).toHaveAttribute('data-shown')
    expect(within(section).getAllByText('Premier quinta à noite')).toHaveLength(1)
    expect(within(section).getByText('Squad complete')).toBeInTheDocument()
    expect(within(section).getByText('5')).toBeInTheDocument()
    expect(within(section).queryByText('Open slot')).not.toBeInTheDocument()
    expect(beatOf(section, "Let's go to Discord")).toHaveAttribute('data-shown')
    // Nothing plays in the cards: no pointer is shown and no join burst is mounted.
    expect(section.querySelector('[class*="animate-seat-burst"]')).toBeNull()
  }

  /** The mockups are decorative: every one sits under an `aria-hidden` ancestor. */
  function expectMockupsHidden(section: HTMLElement) {
    for (const label of ['caio_cz', "Let's go to Discord", 'Filters']) {
      const nodes = within(section).getAllByText(label)
      for (const node of nodes) expect(node.closest('[aria-hidden="true"]')).not.toBeNull()
    }
  }

  it('renders the heading and the three steps in order in the server HTML', async () => {
    await showServerHtml()
    const section = document.getElementById('como-funciona') as HTMLElement

    // The server cannot know the width or the motion preference, so it renders both layouts and CSS
    // shows the one that fits: the stage from 1024px with motion, the cards otherwise. Each carries
    // the heading: the stage pins it above the steps.
    expect(layouts(section)).toEqual(['sticky', 'stacked'])
    const stage = layoutOf(section, 'sticky')
    const cards = layoutOf(section, 'stacked')
    for (const layout of [stage, cards]) {
      expect(within(layout).getByRole('heading', { level: 2 })).toHaveTextContent(
        'From login to a full team in 1 minute.'
      )
    }
    expect(stage).toHaveClass('hidden', 'lg:motion-safe:block')
    expect(cards).toHaveClass('lg:motion-safe:hidden')
    expect(stepTitles(stage)).toEqual(STEP_TITLES)
    expect(stepTitles(cards)).toEqual(STEP_TITLES)
    expect(
      within(cards).getByText(
        'Search by game, language or tag. Nothing there? Create yours with a Discord voice call invite link.'
      )
    ).toBeInTheDocument()
    // The cards' mockups are in their final state: none of them is an animated one.
    expect(cards.querySelector('[data-hiw-mockup]')).toBeNull()
    // Nothing has played in the server HTML.
    expect(stage.querySelector('[data-play]')).toBeNull()
  })

  it('renders the stacked cards with final-state mockups under reduced motion, even when wide', () => {
    matchOnly(WIDE_QUERY, REDUCED_MOTION_QUERY)
    const section = renderHowItWorks()

    expect(layouts(section)).toEqual(['stacked'])
    expect(stepTitles(section)).toEqual(STEP_TITLES)
    expectFinalMockups(section)
    expect(section.querySelector('[data-hiw-mockup]')).toBeNull()
    expectMockupsHidden(section)
  })

  it('renders the stacked cards with final-state mockups below 1024px', () => {
    matchOnly()
    const section = renderHowItWorks()

    expect(layouts(section)).toEqual(['stacked'])
    expect(stepTitles(section)).toEqual(STEP_TITLES)
    expectFinalMockups(section)
    expect(section.querySelector('[data-hiw-mockup]')).toBeNull()
  })

  it('pins the steps in a sticky stage at wide widths, the first step active and none hidden', () => {
    matchOnly(WIDE_QUERY)
    const section = renderHowItWorks()
    const items = within(within(section).getByRole('list')).getAllByRole('listitem')
    const mockups = section.querySelectorAll('[data-hiw-mockup]')

    expect(layouts(section)).toEqual(['sticky'])
    expect(stepTitles(section)).toEqual(STEP_TITLES)
    expect(items.map((item) => item.hasAttribute('data-active'))).toEqual([true, false, false])
    expect(mockups).toHaveLength(3)
    expect([...mockups].map((mockup) => mockup.hasAttribute('data-active'))).toEqual([
      true,
      false,
      false,
    ])
    // Nothing has played before the stage is on screen.
    expect(section.querySelector('[data-play]')).toBeNull()
    for (const item of items) expect(item.closest('[aria-hidden="true"]')).toBeNull()
    expectMockupsHidden(section)
  })

  /** Whether an observed element counts as on screen; the suite's own observer never reports. */
  let onScreen = false
  const OriginalObserver = window.IntersectionObserver
  beforeEach(() => {
    onScreen = false
    window.IntersectionObserver = class {
      constructor(private readonly report: IntersectionObserverCallback) {}
      observe(target: Element) {
        if (!onScreen) return
        this.report(
          [{ isIntersecting: true, intersectionRatio: 1, target } as IntersectionObserverEntry],
          this as unknown as IntersectionObserver
        )
      }
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return []
      }
    } as unknown as typeof IntersectionObserver
  })
  afterEach(() => {
    window.IntersectionObserver = OriginalObserver
  })

  /** Which of the stage's mockups have played. */
  function playedMockups(section: HTMLElement) {
    return [...section.querySelectorAll('[data-hiw-mockup]')].map((mockup) =>
      mockup.hasAttribute('data-play')
    )
  }

  it('plays the first step once the stage is on screen, and only that step', () => {
    onScreen = true
    matchOnly(WIDE_QUERY)
    const section = renderHowItWorks()

    expect(playedMockups(section)).toEqual([true, false, false])
  })

  it('opens on the step the scroll is at when the stage mounts mid-track, not on step 01', () => {
    // The track is 2700px tall and its top has risen 1500px past the viewport's: past two thirds.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      return this.dataset.layout === 'sticky' ? 2700 : 0
    })
    const rect = HTMLElement.prototype.getBoundingClientRect
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement
    ) {
      return this.dataset.layout === 'sticky' ? ({ top: -1500 } as DOMRect) : rect.call(this)
    })
    onScreen = true
    matchOnly(WIDE_QUERY)
    const section = renderHowItWorks()
    const items = within(within(section).getByRole('list')).getAllByRole('listitem')

    expect(items.map((item) => item.hasAttribute('data-active'))).toEqual([false, false, true])
    // The third step plays; the first, never active on screen, does not.
    expect(playedMockups(section)).toEqual([false, false, true])
  })

  it('does not play a mockup again when the stage mounts again', () => {
    onScreen = true
    const wide = mockMediaQuery(WIDE_QUERY, true)
    const section = renderHowItWorks()
    expect(playedMockups(section)).toEqual([true, false, false])

    // The window narrows to the cards and widens back, now with the stage out of sight.
    act(() => wide.set(false))
    expect(layouts(section)).toEqual(['stacked'])
    onScreen = false
    act(() => wide.set(true))

    expect(layouts(section)).toEqual(['sticky'])
    expect(playedMockups(section)).toEqual([true, false, false])
  })

  it('acts the first step out once it plays, and ends signed in, with no looping halo', () => {
    vi.useFakeTimers()
    try {
      onScreen = true
      matchOnly(WIDE_QUERY)
      const section = renderHowItWorks()
      const stage = layoutOf(section, 'sticky')

      // Before its beats run, the first mockup waits signed out; the third waits with open slots.
      expect(beatOf(stage, 'Explore squads')).not.toHaveAttribute('data-shown')
      expect(within(stage).getAllByText('Open slot')).toHaveLength(2)
      act(() => vi.advanceTimersByTime(3_000))

      expect(beatOf(stage, 'Explore squads')).toHaveAttribute('data-shown')
      // The steps not yet active have not moved.
      expect(within(stage).getAllByText('Open slot')).toHaveLength(2)
      expect(stage.querySelector('[class*="animate-halo"]')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    { progress: 0, step: 0 },
    { progress: 0.33, step: 0 },
    { progress: 0.34, step: 1 },
    { progress: 0.66, step: 1 },
    { progress: 0.67, step: 2 },
    { progress: 1, step: 2 },
  ])('makes step $step active at $progress of the track', ({ progress, step }) => {
    expect(stepAt(progress)).toBe(step)
  })
})

describe('landing page', () => {
  afterEach(() => {
    request.locale = 'en'
  })

  it('has its own absolute title, so the root template never doubles the app name', async () => {
    expect((await generateMetadata()).title).toEqual({
      absolute: 'Squadzr — Find your gaming squad',
    })
  })

  it('takes its title, canonical and preview from the language of its URL', async () => {
    request.locale = 'pt-BR'
    const metadata = await generateMetadata()

    expect(metadata.title).toEqual({ absolute: 'Squadzr — Encontre seu squad para jogar' })
    expect(metadata.alternates?.canonical).toBe('https://squadzr.app/pt-br')
    expect(metadata.openGraph).toMatchObject({ locale: 'pt_BR', url: 'https://squadzr.app/pt-br' })
  })

  it('serves /pt-br with the same page and metadata as /, not a copy', () => {
    expect(PortugueseLandingPage).toBe(LandingPage)
    expect(generatePortugueseMetadata).toBe(generateMetadata)
  })

  it('has no route-level loading state, so a cached landing never flashes a skeleton', () => {
    // A loading.tsx at the app root would wrap every segment, and one over the landing would cover
    // the content on every client navigation even when its data is already cached.
    expect(existsSync(join(SRC_DIR, 'app/loading.tsx'))).toBe(false)
    expect(existsSync(join(LANDING_ROUTE_DIR, 'loading.tsx'))).toBe(false)
    expect(existsSync(join(LANDING_ROUTE_DIR, 'pt-br/loading.tsx'))).toBe(false)
  })
})
