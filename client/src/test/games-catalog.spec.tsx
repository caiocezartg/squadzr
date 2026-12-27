/** The Games page in the app shell: the list, search, filters, orders, pages and its other states. */

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { catalogEntry, registerGamesCatalog } from './games-catalog-api'
import { boardSquads } from './fixtures'
import { deferred } from './deferred'
import { createTestQueryClient, renderSquadsFlow } from './harness'
import {
  countHttpCalls,
  getHttpLog,
  httpError,
  httpOk,
  onHttp,
  resetHttpRoutes,
} from './http-router'
import type { MockHttpResponse } from './http-router'

const SHOOTER = [{ slug: 'shooter', name: 'Shooter' }]

/** Sixty games: 1 to 3 are shooters, 2 and 40 have Open Squads, 3 is for two players on PS5. */
const catalog = Array.from({ length: 60 }, (_, index) => {
  const place = index + 1
  return catalogEntry(place, {
    openSquadCount: place === 2 ? 1 : place === 40 ? 4 : 0,
    game: {
      ...(place <= 3 && { genres: SHOOTER }),
      ...(place === 3 && { maxPlayers: 2, platforms: ['ps5'] }),
      ...(place === 60 && { name: 'Aardvark Arena' }),
    },
  })
})

const main = () => within(screen.getByRole('main'))
/** The names of the games on the page, in order. */
const names = () =>
  main()
    .queryAllByRole('link')
    .map((link) => /Game \d+|Aardvark Arena|Twin/.exec(link.textContent ?? '')?.[0])
    .filter(Boolean)
const search = () => main().getByRole('searchbox', { name: 'Search games' })
const order = (name: string) =>
  within(main().getByRole('group', { name: 'Sort by' })).getByRole('button', { name })
const quickGenre = (name: string) =>
  within(main().getByRole('radiogroup', { name: 'Genre' })).getByRole('radio', { name })

function renderGames(url = '/games') {
  return renderSquadsFlow(url, { shell: true, user: null })
}

beforeEach(() => {
  onHttp('GET', '/api/rooms', () => httpOk(boardSquads))
})

describe('the list', () => {
  beforeEach(() => registerGamesCatalog(catalog))

  it('opens with the most popular games, the first five numbered', async () => {
    renderGames()

    const ranked = within(
      await main()
        .findByRole('heading', { name: 'Most popular' })
        .then(() => {
          const [row] = main().getAllByRole('list')
          if (!row) throw new Error('no numbered row')
          return row
        })
    ).getAllByRole('listitem')
    expect(ranked).toHaveLength(5)
    expect(ranked[0]).toHaveTextContent('1Game 1')
    expect(ranked[4]).toHaveTextContent('5Game 5')
    expect(names()).toHaveLength(23)
    expect(main().getByText(/^Find your next game/)).toBeInTheDocument()
    expect(order('Most popular')).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows the first genre, the largest Squad and the Open Squads, and links to the Game Page', async () => {
    renderGames()

    const card = await main().findByRole('link', { name: /Game 2(?!\d)/ })
    expect(card).toHaveTextContent('Shooter')
    expect(card).toHaveTextContent('Up to 5 per squad')
    expect(card).toHaveTextContent('1 open squad')
    expect(card).toHaveAttribute('href', '/games/game-2')
    expect(main().getByRole('link', { name: /Game 1(?!\d)/ })).not.toHaveTextContent('open squad')
  })

  it('leaves the ground alone where a cover fails to load', async () => {
    renderGames()
    const card = await main().findByRole('link', { name: /Game 2(?!\d)/ })
    const cover = card.querySelector('img')
    if (!cover) throw new Error('no cover')

    fireEvent.error(cover)

    expect(card.querySelector('img')).toBeNull()
    expect(card).toHaveTextContent('Game 2')
  })

  it('goes on from the 24th game on page 2, with no numbered row', async () => {
    const { user } = renderGames()
    await main().findByRole('heading', { name: 'Most popular' })

    await user.click(main().getByRole('button', { name: /2/ }))

    expect(await main().findByRole('heading', { name: '60 games' })).toBeInTheDocument()
    expect(names()[0]).toBe('Game 24')
    expect(names()).toHaveLength(24)
    expect(window.location.search).toBe('?page=2')
  })

  it('moves a page past the end to the last one', async () => {
    renderGames('/games?page=90')

    await waitFor(() => expect(window.location.search).toBe('?page=3'))
    await waitFor(() => expect(names()).toHaveLength(13))
  })
})

describe('search, filters and order', () => {
  beforeEach(() => registerGamesCatalog(catalog))

  it('searches by relevance until the player picks an order', async () => {
    const { user } = renderGames('/games?page=2')
    await user.type(search(), 'game 4')

    expect(await main().findByRole('heading', { name: '11 games' })).toBeInTheDocument()
    expect(window.location.search).toBe('?search=game+4')
    expect(getHttpLog().at(-1)?.query.has('sort')).toBe(false)
    expect(order('Most popular')).toHaveAttribute('aria-pressed', 'false')

    await user.click(order('Most popular'))

    expect(order('Most popular')).toHaveAttribute('aria-pressed', 'true')
    expect(window.location.search).toBe('?search=game+4&sort=popular')
  })

  it('orders by Open Squads and by name', async () => {
    const { user } = renderGames()
    await main().findByRole('heading', { name: 'Most popular' })

    await user.click(order('Open squads'))
    await waitFor(() => expect(names().slice(0, 2)).toEqual(['Game 40', 'Game 2']))

    await user.click(order('A to Z'))
    await waitFor(() => expect(names()[0]).toBe('Aardvark Arena'))
    expect(window.location.search).toBe('?sort=name')
  })

  it('adds up the filters of the panel, counts them and removes them one by one', async () => {
    const { user } = renderGames('/games?page=2')
    await user.click(await main().findByRole('button', { name: /^Filters/ }))
    const panel = within(await screen.findByRole('dialog', { name: 'Filters' }))

    await user.click(panel.getByRole('radio', { name: 'Shooter' }))
    expect(await panel.findByRole('button', { name: 'Show 3 games' })).toBeInTheDocument()
    await user.click(panel.getByRole('radio', { name: 'PS5' }))
    await user.click(panel.getByRole('button', { name: '2' }))
    await user.click(await panel.findByRole('button', { name: 'Show 1 game' }))

    expect(window.location.search).toBe('?genre=shooter&platform=ps5&size=2')
    await waitFor(() => expect(names()).toEqual(['Game 3']))
    expect(main().getByRole('button', { name: /^Filters.*3 active/ })).toBeInTheDocument()

    const chips = within(main().getByRole('group', { name: 'Active filters' }))
    await user.click(chips.getByRole('button', { name: /PS5/ }))
    await user.click(chips.getByRole('button', { name: /Squad of 2/ }))
    await waitFor(() => expect(names()).toEqual(['Game 1', 'Game 2', 'Game 3']))

    await user.click(chips.getByRole('button', { name: 'Clear' }))
    expect(window.location.search).toBe('')
    expect(await main().findByRole('heading', { name: 'Most popular' })).toBeInTheDocument()
  })

  it('closes the panel with Escape', async () => {
    const { user } = renderGames()
    await user.click(await main().findByRole('button', { name: /^Filters/ }))
    await screen.findByRole('dialog', { name: 'Filters' })

    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('filters by a genre chip, together with the search and the order of a shared link', async () => {
    const { user } = renderGames('/games?search=game&open=true&sort=name')
    await waitFor(() => expect(names()).toEqual(['Game 2', 'Game 40']))
    expect(search()).toHaveValue('game')

    await user.click(quickGenre('Shooter'))

    await waitFor(() => expect(names()).toEqual(['Game 2']))
    expect(quickGenre('Shooter')).toBeChecked()
    expect(window.location.search).toBe('?search=game&genre=shooter&open=true&sort=name')
  })
})

describe('games that share a name or a slug', () => {
  it('shows the release year of same-name games, and no link to a page that is not theirs', async () => {
    registerGamesCatalog([
      catalogEntry(1, { game: { name: 'Twin', slug: 'twin', releaseYear: 2004 } }),
      catalogEntry(2, {
        game: { name: 'Twin', slug: 'twin', releaseYear: 2019 },
        isCanonicalForSlug: false,
      }),
    ])
    renderGames()

    expect(await main().findByRole('link', { name: /Twin.*2004/ })).toBeInTheDocument()
    expect(main().getByText('2019')).toBeInTheDocument()
    expect(main().queryByRole('link', { name: /2019/ })).not.toBeInTheDocument()
  })
})

describe('the other states', () => {
  it('offers a way out of a search with no games', async () => {
    registerGamesCatalog(catalog)
    const { user } = renderGames('/games?search=zzz&genre=moba')
    expect(await main().findByText('No games found')).toBeInTheDocument()

    await user.click(main().getByRole('button', { name: 'Clear filters' }))

    expect(await main().findByRole('heading', { name: 'Most popular' })).toBeInTheDocument()
    expect(search()).toHaveValue('')
    expect(window.location.search).toBe('')
  })

  it('says that the list failed to load, and tries again', async () => {
    onHttp('GET', '/api/games/catalog', () => httpError(500, { error: 'Internal' }))
    const { user } = renderGames()
    expect(await main().findByText('Failed to load the games.')).toBeInTheDocument()

    resetHttpRoutes()
    registerGamesCatalog(catalog)
    await user.click(main().getByRole('button', { name: 'Try again' }))

    expect(await main().findByRole('heading', { name: 'Most popular' })).toBeInTheDocument()
  })

  it('keeps the list on the page until the next one arrives', async () => {
    registerGamesCatalog(catalog)
    const { user } = renderGames()
    await main().findByRole('heading', { name: 'Most popular' })
    const next = deferred<MockHttpResponse>()
    resetHttpRoutes()
    onHttp('GET', '/api/games/catalog', () => next.promise)

    await user.click(quickGenre('MOBA'))

    expect(names()).toHaveLength(23)
    expect(screen.queryByTestId('games-catalog-skeleton')).not.toBeInTheDocument()

    next.resolve(httpOk({ totalGames: 60, total: 1, games: [catalogEntry(7)] }))
    await waitFor(() => expect(names()).toEqual(['Game 7']))
  })

  it('shows the cached list at once when the player comes back', async () => {
    registerGamesCatalog(catalog)
    const queryClient = createTestQueryClient()
    const first = renderSquadsFlow('/games', { shell: true, user: null, queryClient })
    expect(screen.getByTestId('games-catalog-skeleton')).toBeInTheDocument()
    await main().findByRole('heading', { name: 'Most popular' })
    first.unmount()

    renderSquadsFlow('/games', { shell: true, user: null, queryClient })

    expect(names()).toHaveLength(23)
    expect(screen.queryByTestId('games-catalog-skeleton')).not.toBeInTheDocument()
    expect(countHttpCalls('GET', '/api/games/catalog')).toBeGreaterThan(0)
  })
})
