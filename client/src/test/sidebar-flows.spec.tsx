/**
 * The flows of the sidebar shell (CCC-106): the squad count, "Create squad" on the board and in the
 * Lobby, `?create=1`, the visitor's `?join=` prompt, the code form, the language switch, the drawer
 * below 1024px, the one bell, and warm-cache navigation between the pages.
 */

import { normalizeSearchText } from '@squadzr/schemas'
import { act, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { focusManager } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WIDE_QUERY } from '@/components/layout/wide-query'
import { LOCALE_COOKIE } from '@/i18n/locales'
import { squadQueryKey } from '@/features/lobby/squad-details'
// Loads the create dialog here, so its first import does not count in the wait of a test.
import '@/features/squad-creation'
import {
  boardGames,
  boardSquads,
  lobbySquad,
  lobbySquadResponse,
  openSquad,
  squadReadyNotification,
} from './fixtures'
import { createTestQueryClient, renderSquadsFlow } from './harness'
import type { RenderSquadsFlowOptions } from './harness'
import { countHttpCalls, httpError, httpOk, onHttp } from './http-router'
import type { MockHttpResponse } from './http-router'
import { mockMediaQuery } from './media-query'
import { authStore } from './stubs'
import type { RoomsResponse } from '@/types'

function registerRoutes(rooms: RoomsResponse = boardSquads): void {
  onHttp('GET', '/api/rooms', () => httpOk(rooms))
  onHttp('GET', '/api/rooms/:code', () => httpOk(lobbySquadResponse))
  onHttp('GET', '/api/rooms/my', () => httpOk({ hosted: [], joined: [] }))
  onHttp('POST', '/api/rooms/:code/join', () => httpOk({ ok: true }))
  onHttp('GET', '/api/notifications', () => httpOk({ notifications: [] }))
  onHttp('GET', '/api/games', (request) => {
    const search = normalizeSearchText(request.query.get('search') ?? '')
    return httpOk({
      games: boardGames.games.filter((game) => normalizeSearchText(game.name).includes(search)),
    })
  })
}

function renderShell(url: string, options: Omit<RenderSquadsFlowOptions, 'shell'> = {}) {
  return renderSquadsFlow(url, { shell: true, ...options })
}

function sidebar() {
  return within(screen.getByRole('complementary', { name: 'Menu' }))
}

beforeEach(() => {
  registerRoutes()
})

afterEach(() => {
  vi.restoreAllMocks()
  document.cookie = `${LOCALE_COOKIE}=; path=/; max-age=0`
})

describe('the squad count', () => {
  it('is the length of the unfiltered board list, whatever the board filters', async () => {
    renderShell('/squads?search=nothing-matches-this')

    expect(await sidebar().findByText(String(boardSquads.rooms.length))).toBeInTheDocument()
    expect(await screen.findByText('No squads found')).toBeInTheDocument()
  })

  it('moves with the board list while the board is open', async () => {
    const queryClient = createTestQueryClient()
    renderShell('/squads', { queryClient })
    await sidebar().findByText('3')

    act(() => queryClient.setQueryData(['squads'], { rooms: [openSquad] }))

    expect(await sidebar().findByText('1')).toBeInTheDocument()
  })

  it('reads the list again when the window regains focus', async () => {
    const queryClient = createTestQueryClient()
    renderShell('/squads', { queryClient })
    await sidebar().findByText('3')
    registerRoutes({ rooms: [openSquad] })
    // The list is fresh for a minute, so the focus read applies to a list that went stale.
    await act(() => queryClient.invalidateQueries({ queryKey: ['squads'], refetchType: 'none' }))

    act(() => {
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })

    expect(await sidebar().findByText('1')).toBeInTheDocument()
    focusManager.setFocused(undefined)
  })

  it('reads the list again when the viewer navigates to another page', async () => {
    const { navigation } = renderShell('/squads')
    await sidebar().findByText('3')
    const readsBefore = countHttpCalls('GET', '/api/rooms')
    registerRoutes({ rooms: [openSquad] })

    act(() => navigation.history.push('/'))

    expect(await sidebar().findByText('1')).toBeInTheDocument()
    expect(countHttpCalls('GET', '/api/rooms')).toBeGreaterThan(readsBefore)
  })
})

describe('Create squad', () => {
  it('opens the create dialog on the board, with its form and no loading state', async () => {
    const { user } = renderShell('/squads')
    await screen.findByText('Ranked grind')

    await user.click(sidebar().getByRole('button', { name: 'Create squad' }))

    expect(await screen.findByText('Choose the game')).toBeInTheDocument()
    expect(screen.getByLabelText('Which game will you play?')).toBeInTheDocument()
  })

  it('opens the same dialog in the Lobby', async () => {
    const { user } = renderShell(`/squads/${lobbySquad.code}`)

    await user.click(sidebar().getByRole('button', { name: 'Create squad' }))

    expect(await screen.findByText('Choose the game')).toBeInTheDocument()
    expect(screen.getByLabelText('Which game will you play?')).toBeInTheDocument()
  })

  it('asks a visitor to sign in and returns to the same page with the create request', async () => {
    const { user } = renderShell('/squads?search=ranked', { user: null })
    await screen.findByText('Ranked grind')

    await user.click(sidebar().getByRole('button', { name: 'Create squad' }))
    expect(await screen.findByText('Sign in required')).toBeInTheDocument()
    expect(screen.getByText(/creating a squad requires signing in/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue with Discord' }))

    expect(authStore.signInSocialCalls).toEqual([
      {
        provider: 'discord',
        callbackURL: `${window.location.origin}/squads?search=ranked&create=1`,
      },
    ])
  })
})

describe('?create=1', () => {
  it('opens the create dialog on load and drops the parameter', async () => {
    const { navigation } = renderShell('/squads?create=1')

    expect(await screen.findByText('Choose the game')).toBeInTheDocument()
    await waitFor(() => expect(navigation.history.location.search).toBe(''))
    expect(navigation.history.location.pathname).toBe('/squads')
  })

  it('keeps the other parameters of the URL when it drops the parameter', async () => {
    const { navigation } = renderShell('/squads?language=en&create=1')

    expect(await screen.findByText('Choose the game')).toBeInTheDocument()
    await waitFor(() => expect(navigation.history.location.search).toBe('?language=en'))
  })

  it('gives a visitor the sign-in prompt, which returns to the same URL', async () => {
    const { user, navigation } = renderShell('/squads?create=1', { user: null })

    expect(await screen.findByText('Sign in required')).toBeInTheDocument()
    expect(screen.queryByText('Choose the game')).not.toBeInTheDocument()
    expect(navigation.history.location.search).toBe('?create=1')
    await user.click(screen.getByRole('button', { name: 'Continue with Discord' }))

    expect(authStore.signInSocialCalls).toEqual([
      { provider: 'discord', callbackURL: `${window.location.origin}/squads?create=1` },
    ])
  })
})

describe('?create=1&game=<slug>', () => {
  /** Answers the slug read as the API does, for the two games of the board's catalog. */
  function registerSlugs(): void {
    onHttp('GET', '/api/games/slug/:slug', ({ params }) => {
      const game = boardGames.games.find((candidate) => candidate.slug === params.slug)
      return game
        ? httpOk({ game: { game, openSquadCount: 0 } })
        : httpError(404, { error: 'GAME_NOT_FOUND', message: 'Game not found' })
    })
  }

  const slugReads = () => countHttpCalls('GET', '/api/games/slug/:slug')

  async function expectGameStep(): Promise<void> {
    expect(await screen.findByText('Choose the game')).toBeInTheDocument()
    expect(screen.getByLabelText('Which game will you play?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
  }

  beforeEach(registerSlugs)

  it('opens on the details step with the game selected, as if the player had picked it', async () => {
    const { user, navigation } = renderShell('/squads?language=en&create=1&game=lol')

    const dialog = within(await screen.findByRole('dialog', { name: 'Squad details' }))
    expect(dialog.getByText('League of Legends')).toBeInTheDocument()
    // The game's own maximum and its only platform.
    expect(dialog.getByText('5')).toBeInTheDocument()
    expect(dialog.getByRole('radio', { name: 'PC' })).toBeChecked()
    // Both parameters go, and the board keeps its filter.
    await waitFor(() => expect(navigation.history.location.search).toBe('?language=en'))

    await user.click(dialog.getByRole('button', { name: 'Change game' }))
    expect(await screen.findByLabelText('Which game will you play?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
  })

  it('gives a visitor the sign-in prompt, whose return path keeps the game', async () => {
    const { user } = renderShell('/squads?create=1&game=lol', { user: null })

    expect(await screen.findByText('Sign in required')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue with Discord' }))

    expect(authStore.signInSocialCalls).toEqual([
      { provider: 'discord', callbackURL: `${window.location.origin}/squads?create=1&game=lol` },
    ])
    expect(slugReads()).toBe(0)
  })

  it('drops both parameters when the visitor closes the prompt, and keeps the filters', async () => {
    const { user, navigation } = renderShell('/squads?create=1&game=lol&tag=ranked', { user: null })
    await screen.findByText('Sign in required')

    await user.click(screen.getByRole('button', { name: 'Maybe later' }))

    await waitFor(() => expect(navigation.history.location.search).toBe('?tag=ranked'))
  })

  it('opens on the game step with nothing selected for an unknown slug', async () => {
    const { navigation } = renderShell('/squads?create=1&game=no-such-game')

    await expectGameStep()
    expect(slugReads()).toBe(1)
    expect(navigation.history.location.search).toBe('')
  })

  it('opens on the game step for a slug outside the contract, without asking the API', async () => {
    renderShell('/squads?create=1&game=Not%20a%20slug')

    await expectGameStep()
    expect(slugReads()).toBe(0)
  })

  it.each([
    ['answers 500', () => httpError(500, { error: 'INTERNAL', message: 'Down' })],
    ['breaks the contract', () => httpOk({ game: null })],
    ['loses the network', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('opens on the game step when the read %s', async (_case, answer) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    onHttp('GET', '/api/games/slug/:slug', answer)
    renderShell('/squads?create=1&game=lol')

    await expectGameStep()
  })

  it('keeps the dialog the player opened while a slow game read was still running', async () => {
    let answer = (_response: MockHttpResponse): void => undefined
    onHttp(
      'GET',
      '/api/games/slug/:slug',
      () => new Promise<MockHttpResponse>((resolve) => (answer = resolve))
    )
    const { user } = renderShell('/squads?create=1&game=lol')
    await waitFor(() => expect(slugReads()).toBe(1))

    await user.click(sidebar().getByRole('button', { name: 'Create squad' }))
    await expectGameStep()
    await act(async () => {
      answer(httpOk({ game: { game: boardGames.games[0], openSquadCount: 0 } }))
      await Promise.resolve()
    })

    await expectGameStep()
  })

  it('leaves the plain ?create=1 and the sidebar button on the game step', async () => {
    renderShell('/squads?create=1')

    await expectGameStep()
    expect(slugReads()).toBe(0)
  })
})

describe('?join=', () => {
  it('opens the sign-in prompt for a visitor, which returns to the invite link', async () => {
    const { user } = renderShell('/squads?join=ABC123', { user: null })

    expect(await screen.findByText('Sign in required')).toBeInTheDocument()
    expect(screen.getByText('ABC123')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue with Discord' }))

    expect(authStore.signInSocialCalls).toEqual([
      { provider: 'discord', callbackURL: `${window.location.origin}/squads?join=ABC123` },
    ])
    expect(countHttpCalls('POST', '/api/rooms/:code/join')).toBe(0)
  })

  it('stays closed once the visitor closes the prompt', async () => {
    const { user } = renderShell('/squads?join=ABC123', { user: null })
    await screen.findByText('Sign in required')

    await user.click(screen.getByRole('button', { name: 'Maybe later' }))

    await waitFor(() => expect(screen.queryByText('Sign in required')).not.toBeInTheDocument())
  })

  it('opens the Lobby for a signed-in viewer without joining, and with no prompt', async () => {
    const { navigation } = renderShell('/squads?join=ABC123')

    // Replaced, so Back leaves the Lobby instead of opening the invite again.
    await waitFor(() =>
      expect(navigation.calls).toContainEqual({ method: 'replace', href: '/squads/ABC123' })
    )
    expect(countHttpCalls('POST', '/api/rooms/:code/join')).toBe(0)
    expect(screen.queryByText('Sign in required')).not.toBeInTheDocument()
  })
})

/** Opens the code field with the `#` button and gives it back. */
async function openCodeField(user: UserEvent): Promise<HTMLElement> {
  await user.click(sidebar().getByRole('button', { name: 'Join by code' }))
  return sidebar().getByRole('textbox', { name: 'Squad code' })
}

describe('the code form', () => {
  it('opens under the # button, focused, and closes with it', async () => {
    const { user } = renderShell('/')
    const toggle = sidebar().getByRole('button', { name: 'Join by code' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(sidebar().queryByRole('textbox')).not.toBeInTheDocument()

    toggle.focus()
    await user.keyboard('{Enter}')

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(sidebar().getByRole('textbox', { name: 'Squad code' })).toHaveFocus()

    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(sidebar().queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('stays open while it has text', async () => {
    const { user } = renderShell('/')
    const input = await openCodeField(user)
    await user.type(input, 'abc')

    await user.click(sidebar().getByRole('button', { name: 'Join by code' }))

    expect(input).toHaveValue('abc')
    expect(input).toHaveFocus()
  })

  it('closes with Escape, which gives the focus back to the # button', async () => {
    const { user } = renderShell('/')
    await user.type(await openCodeField(user), 'abc{Escape}')

    expect(sidebar().queryByRole('textbox')).not.toBeInTheDocument()
    expect(sidebar().getByRole('button', { name: 'Join by code' })).toHaveFocus()

    expect(await openCodeField(user)).toHaveValue('')
  })

  it('opens the Lobby of a valid code, in any case', async () => {
    const { user, navigation } = renderShell('/')

    await user.type(await openCodeField(user), 'abc123')
    await user.click(sidebar().getByRole('button', { name: 'Join the squad with this code' }))

    expect(navigation.calls).toEqual([{ method: 'push', href: '/squads/ABC123' }])
  })

  it('accepts the code as it is shown, with its #', async () => {
    const { user, navigation } = renderShell('/')

    await user.type(await openCodeField(user), '#vlr77a{Enter}')

    expect(navigation.calls).toEqual([{ method: 'push', href: '/squads/VLR77A' }])
  })

  it.each(['abc', 'abc1234', 'abc-12', ''])(
    'shows a message and makes no request for the code "%s"',
    async (code) => {
      const { user, navigation } = renderShell('/')
      await sidebar().findByText('3')
      const requestsBefore = countHttpCalls('GET', '/api/rooms')
      const input = await openCodeField(user)

      if (code) await user.type(input, code)
      await user.click(sidebar().getByRole('button', { name: 'Join the squad with this code' }))

      expect(sidebar().getByRole('alert')).toHaveTextContent(
        'A squad code has 6 letters or digits.'
      )
      expect(navigation.calls).toEqual([])
      expect(countHttpCalls('GET', '/api/rooms')).toBe(requestsBefore)
      expect(countHttpCalls('POST', '/api/rooms/:code/join')).toBe(0)
    }
  )

  it('takes the message away once the viewer edits the code', async () => {
    const { user } = renderShell('/')
    const input = await openCodeField(user)
    await user.type(input, 'abc{Enter}')
    expect(sidebar().getByRole('alert')).toBeInTheDocument()

    await user.type(input, '1')

    expect(sidebar().queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('the language switch', () => {
  it('writes the cookie and refreshes the route from the sidebar', async () => {
    const { user, navigation } = renderShell('/squads')

    await user.click(sidebar().getByRole('button', { name: 'PT' }))

    expect(document.cookie).toContain(`${LOCALE_COOKIE}=pt-BR`)
    expect(navigation.calls).toEqual([{ method: 'refresh' }])
  })
})

describe('the current page', () => {
  it.each([
    ['/squads', /^All squads/],
    ['/games', /^Games/],
  ])('is marked on %s and nowhere else', (url, name) => {
    renderShell(url)

    const pages = within(sidebar().getByRole('navigation', { name: 'Navigation' }))
    const marked = pages.getAllByRole('link').filter((link) => link.hasAttribute('aria-current'))
    expect(marked).toEqual([pages.getByRole('link', { name })])
  })
})

describe('the drawer', () => {
  /** The menu button of the top bar: the only way to the sidebar below 1024px. */
  function menuButton(): HTMLElement {
    return within(screen.getByRole('banner')).getByRole('button', { name: 'Open menu' })
  }

  it('stays open when Escape closes its code field', async () => {
    const { user } = renderShell('/')
    await user.click(menuButton())
    const drawer = within(await screen.findByRole('dialog', { name: 'Menu' }))
    await user.click(drawer.getByRole('button', { name: 'Join by code' }))

    await user.type(drawer.getByRole('textbox', { name: 'Squad code' }), 'abc{Escape}')

    expect(drawer.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument()
  })

  it('opens from the menu button with the sidebar in it, and closes with Escape', async () => {
    const { user } = renderShell('/')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(menuButton())

    const drawer = within(await screen.findByRole('dialog', { name: 'Menu' }))
    expect(drawer.getByRole('button', { name: 'Create squad' })).toBeInTheDocument()
    expect(drawer.getByLabelText('Join by code')).toBeInTheDocument()
    expect(drawer.getByRole('link', { name: /^All squads/ })).toBeInTheDocument()
    expect(drawer.getByRole('button', { name: 'Caio' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('returns focus to the menu button when it closes', async () => {
    const { user } = renderShell('/')
    const button = menuButton()

    await user.click(button)
    await screen.findByRole('dialog', { name: 'Menu' })
    await user.keyboard('{Escape}')

    await waitFor(() => expect(button).toHaveFocus())
  })

  it('traps focus: Tab never leaves the drawer', async () => {
    const { user } = renderShell('/')
    await user.click(menuButton())
    const dialog = await screen.findByRole('dialog', { name: 'Menu' })
    const outside = within(screen.getByRole('banner', { hidden: true })).getByRole('link', {
      name: 'Squadzr — home',
      hidden: true,
    })

    // Base UI moves focus into the drawer on a frame after it opens, and back in from a focus guard on
    // a frame after a Tab leaves an end. Each step waits for that frame, so a slow runner cannot press
    // Tab while the last move is still pending.
    const focusInside = () =>
      waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement), {
        timeout: 5000,
      })
    await focusInside()
    const tabbables = dialog.querySelectorAll('a[href], button:not([disabled]), input').length

    // Tab and Shift+Tab past either end of the drawer: Base UI's focus guards send focus back in.
    for (const shift of [false, true]) {
      for (let press = 0; press < tabbables + 2; press += 1) {
        await user.tab({ shift })
        expect(outside).not.toHaveFocus()
        await focusInside()
      }
    }
  }, 30_000)

  it('closes on navigation', async () => {
    const { user, navigation } = renderShell('/')
    await user.click(menuButton())

    await user.click(
      within(await screen.findByRole('dialog', { name: 'Menu' })).getByRole('link', {
        name: /^All squads/,
      })
    )

    expect(navigation.calls).toEqual([{ method: 'push', href: '/squads' }])
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('closes when the page changes under it', async () => {
    const { user, navigation } = renderShell('/squads')
    await user.click(menuButton())
    await screen.findByRole('dialog', { name: 'Menu' })

    act(() => navigation.history.push('/'))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('closes when the viewport grows to the widths that have the sidebar column', async () => {
    const wide = mockMediaQuery(WIDE_QUERY, false)
    const { user } = renderShell('/')
    await user.click(menuButton())
    await screen.findByRole('dialog', { name: 'Menu' })

    act(() => wide.set(true))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('closes itself before it opens the create dialog', async () => {
    const { user } = renderShell('/')
    await user.click(menuButton())

    await user.click(
      within(await screen.findByRole('dialog', { name: 'Menu' })).getByRole('button', {
        name: 'Create squad',
      })
    )

    expect(await screen.findByText('Choose the game')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()
  })
})

describe('the bell', () => {
  beforeEach(() => {
    onHttp('GET', '/api/notifications', () => httpOk({ notifications: [squadReadyNotification] }))
  })

  /** Every bell on screen: its accessible name carries the unread count. */
  function bells(): HTMLElement[] {
    return screen.queryAllByRole('button', { name: 'Notifications, 1 unread' })
  }

  it('is only in the top bar below 1024px', async () => {
    mockMediaQuery(WIDE_QUERY, false)
    renderShell('/squads')

    await screen.findByRole('button', { name: 'Notifications, 1 unread' })

    expect(bells()).toHaveLength(1)
    expect(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Notifications, 1 unread' })
    ).toBeInTheDocument()
  })

  it('is beside the logo in the sidebar at 1024px and up, and not in the top bar', async () => {
    mockMediaQuery(WIDE_QUERY, true)
    renderShell('/squads')

    const bell = await screen.findByRole('button', { name: 'Notifications, 1 unread' })

    expect(bells()).toHaveLength(1)
    expect(screen.getByRole('banner')).not.toContainElement(bell)
    expect(screen.getByRole('complementary', { name: 'Menu' })).toContainElement(bell)
    expect(bell.closest('main')).toBeNull()
  })

  it('is in the sidebar on the Lobby at 1024px and up, once', async () => {
    mockMediaQuery(WIDE_QUERY, true)
    const { navigation } = renderShell('/')
    act(() => navigation.history.push(`/squads/${lobbySquad.code}`))

    await screen.findByRole('button', { name: 'Notifications, 1 unread' })

    expect(bells()).toHaveLength(1)
  })

  it("holds the bell's place in the sidebar before the width is known", async () => {
    // The server render and the first client render take the width as narrow; at 1024px and up the
    // sidebar still shows the bell's square, so the live bell does not pop in.
    mockMediaQuery(WIDE_QUERY, false)
    renderShell('/squads')

    const sidebar = await screen.findByRole('complementary', { name: 'Menu' })
    const placeholder = sidebar.querySelector('[aria-hidden="true"].lg\\:flex')

    expect(placeholder).not.toBeNull()
    expect(placeholder?.tagName).toBe('SPAN')
    await screen.findByRole('button', { name: 'Notifications, 1 unread' })
    expect(bells()).toHaveLength(1)
  })

  it('is not shown to a visitor', async () => {
    renderShell('/squads', { user: null })
    await screen.findByText('Ranked grind')

    expect(bells()).toHaveLength(0)
  })

  it('moves from the top bar to the sidebar when the viewport grows', async () => {
    const wide = mockMediaQuery(WIDE_QUERY, false)
    renderShell('/squads')
    await screen.findByRole('button', { name: 'Notifications, 1 unread' })

    act(() => wide.set(true))

    await waitFor(() =>
      expect(screen.getByRole('banner')).not.toContainElement(bells()[0] as HTMLElement)
    )
    expect(bells()).toHaveLength(1)
  })
})

describe('warm cache', () => {
  it('navigates board → Lobby → board → Lobby with no skeleton', async () => {
    const queryClient = createTestQueryClient()
    // What the layout's and the pages' server reads have already dehydrated on a warm navigation.
    queryClient.setQueryData(['squads'], boardSquads)
    queryClient.setQueryData(squadQueryKey(lobbySquad.code), lobbySquadResponse)
    const { navigation } = renderShell('/squads', { queryClient })
    const noSkeleton = () => {
      expect(screen.queryByTestId('squad-board-skeleton')).not.toBeInTheDocument()
      expect(screen.queryByTestId('lobby-skeleton')).not.toBeInTheDocument()
    }

    expect(await screen.findByText('Ranked grind')).toBeInTheDocument()
    noSkeleton()

    act(() => navigation.history.push(`/squads/${lobbySquad.code}`))
    noSkeleton()
    expect(await screen.findByText(lobbySquad.name)).toBeInTheDocument()
    noSkeleton()

    act(() => navigation.history.push('/squads'))
    noSkeleton()
    expect(await screen.findByText('Ranked grind')).toBeInTheDocument()
    noSkeleton()

    act(() => navigation.history.push(`/squads/${lobbySquad.code}`))
    noSkeleton()
    expect(await screen.findByText(lobbySquad.name)).toBeInTheDocument()
    noSkeleton()
  })
})
