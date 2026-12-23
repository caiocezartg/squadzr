/**
 * The live column of the Game Page (#231): the game's Open Squads read from the board's cache entry and
 * kept live by the board's realtime events, joined by the board's rules. HTTP runs through the
 * deterministic adapter (./http-router) and WebSocket through the mock socket (./ws-mock).
 */

import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JoinRoomResponse } from '@squadzr/schemas'
import { GameLiveSquads } from '@/components/game-page/game-live-squads'
import type { Game, Squad } from '@/types'
import { fullSquad, gameLol, memberSquad, openSquad, previewMembers } from './fixtures'
import { createTestQueryClient } from './harness'
import { countHttpCalls, httpError, httpOk, onHttp } from './http-router'
import { EnglishIntlProvider } from './intl'
import { createHarnessNavigation } from './navigation'
import { authStore, fakeSession, signInAsFakeUser, signOutFakeUser } from './stubs'
import { openLatestWebSocket, sendFromServer, serverSentFrames } from './ws-flows'

const GAME_PAGE = '/games/lol'

/** The list the server holds; a test changes it before it announces the change. */
let serverRooms: Squad[]

const newSquad: Squad = {
  ...openSquad,
  id: 'aaaaaaaa-0000-4000-8000-00000000000b',
  code: 'NEW001',
  name: 'Fresh squad',
  createdAt: new Date().toISOString(),
}

const joinResponse: JoinRoomResponse = {
  message: 'Joined squad',
  roomMember: {
    id: 'bbbbbbbb-0000-4000-8000-000000000001',
    roomId: openSquad.id,
    userId: 'user-1',
    joinedAt: new Date().toISOString(),
  },
}

interface RenderColumnOptions {
  readonly game?: Game
  readonly guest?: boolean
  readonly openSquadCount?: number
  readonly queryClient?: QueryClient
}

function renderColumn({
  game = gameLol,
  guest = false,
  openSquadCount = 2,
  queryClient = createTestQueryClient(),
}: RenderColumnOptions = {}) {
  if (guest) signOutFakeUser()
  else signInAsFakeUser()
  const navigation = createHarnessNavigation(GAME_PAGE)
  render(
    <EnglishIntlProvider session={fakeSession()}>
      <QueryClientProvider client={queryClient}>
        <GameLiveSquads game={game} openSquadCount={openSquadCount} />
      </QueryClientProvider>
    </EnglishIntlProvider>
  )
  return { user: userEvent.setup({ delay: null }), navigation }
}

/** The number the heading states and the Squads the list holds, which must always agree. */
function column(): { heading: string | null; names: (string | null)[] } {
  return {
    heading: screen.getByRole('heading', { level: 2 }).textContent,
    names: within(screen.getByRole('list'))
      .getAllByRole('listitem')
      .map((row) => row.querySelector('span')!.textContent),
  }
}

function row(name: string): HTMLElement {
  return screen.getByText(name).closest<HTMLElement>('button, a')!
}

function updated(squad: Squad, memberCount: number) {
  return {
    type: 'room_updated',
    payload: { roomId: squad.id, roomCode: squad.code, memberCount },
  }
}

beforeEach(() => {
  serverRooms = [openSquad, fullSquad, memberSquad]
  onHttp('GET', '/api/rooms', () => httpOk({ rooms: serverRooms }))
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('game page — the list', () => {
  it('lists the Open Squads of this game alone, newest first, and counts them', async () => {
    renderColumn()

    await screen.findByText('Ranked grind')
    expect(column()).toEqual({
      heading: '2 open squads',
      names: ['Ranked grind', 'Casual five stack'],
    })
  })

  it('shows a Squad’s name, language, platform, seats and count, and none of its tags', async () => {
    serverRooms = [{ ...openSquad, platform: 'ps5' }]
    renderColumn()
    await screen.findByText('Ranked grind')
    const open = row('Ranked grind')

    expect(open).toHaveAccessibleName(
      'Ranked grind — League of Legends, EN-US, PS5, 1 of 5 players'
    )
    expect(within(open).getByText('EN-US')).toBeInTheDocument()
    expect(within(open).getByText('PS5').querySelector('[data-mark="playstation"]')).not.toBeNull()
    expect(open).not.toHaveTextContent(/ranked|#/)
    expect(open).toHaveTextContent('1/5')
    // The host, then the four seats still open.
    expect(open.querySelectorAll('[data-rail-circle]')).toHaveLength(5)
    expect(within(open).getByRole('img', { name: 'Mia' })).toBeInTheDocument()
  })

  it('has no platform chip for a Squad without a platform', async () => {
    renderColumn()
    await screen.findByText('Ranked grind')

    expect(row('Ranked grind').querySelector('[data-mark]')).toBeNull()
  })

  it('counts the seats of a large Squad that the row does not draw', async () => {
    serverRooms = [
      { ...openSquad, maxPlayers: 40, memberCount: 9, memberPreview: previewMembers(9) },
    ]
    renderColumn()

    await screen.findByText('Ranked grind')
    expect(within(row('Ranked grind')).getByText('+35')).toBeInTheDocument()
  })

  it('rings the seats in the column’s own ground, not the card’s see-through one', async () => {
    renderColumn()
    await screen.findByText('Ranked grind')

    expect(row('Ranked grind')).toHaveClass('[--color-squad-cut:var(--color-menu)]')
  })
})

describe('game page — initials', () => {
  it('moves the initials of a covered seat clear of the next one, and leaves the last seat’s centred', async () => {
    const members = previewMembers(5).map((member) => ({ ...member, image: null }))
    serverRooms = [{ ...openSquad, memberCount: 5, memberPreview: members }]
    renderColumn()
    await screen.findByText('Ranked grind')

    const faces = within(row('Ranked grind')).getAllByRole('img')
    expect(faces.map((face) => face.querySelector('.mr-1\\.5') !== null)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ])
  })
})

describe('game page — live changes', () => {
  async function renderLive(): Promise<void> {
    renderColumn()
    await screen.findByText('Ranked grind')
    openLatestWebSocket()
    await waitFor(() =>
      expect(serverSentFrames()).toEqual(
        expect.arrayContaining([expect.objectContaining({ type: 'subscribe_lobby' })])
      )
    )
  }

  it('shows a Squad that opens, first, and counts it', async () => {
    await renderLive()

    serverRooms = [...serverRooms, newSquad]
    sendFromServer({ type: 'room_created', payload: { room: newSquad } })

    await screen.findByText('Fresh squad')
    expect(column()).toEqual({
      heading: '3 open squads',
      names: ['Fresh squad', 'Ranked grind', 'Casual five stack'],
    })
  })

  it('ignores a Squad of another game that opens', async () => {
    await renderLive()
    const fetches = countHttpCalls('GET', '/api/rooms')
    const other: Squad = { ...fullSquad, id: newSquad.id, code: 'OTHER1', name: 'Other game' }

    serverRooms = [...serverRooms, other]
    sendFromServer({ type: 'room_created', payload: { room: other } })

    await waitFor(() => expect(countHttpCalls('GET', '/api/rooms')).toBeGreaterThan(fetches))
    expect(column().heading).toBe('2 open squads')
  })

  it('pops the new member into their seat, once', async () => {
    await renderLive()

    serverRooms = [
      { ...openSquad, memberCount: 2, memberPreview: previewMembers(2) },
      ...serverRooms.slice(1),
    ]
    sendFromServer(updated(openSquad, 2))

    await waitFor(() => expect(row('Ranked grind')).toHaveAccessibleName(/, 2 of 5 players$/))
    const seats = [...row('Ranked grind').querySelectorAll('[data-rail-circle]')]
    expect(seats.map((seat) => seat.hasAttribute('data-arriving'))).toEqual([
      false,
      true,
      false,
      false,
      false,
    ])
    // The pop runs only for a viewer who takes motion; without it the circle is just there.
    const pop = seats[1]!.querySelector('[class*="animate-card-seat-fill"]')!
    expect(pop.className).toMatch(/(^| )motion-safe:animate-card-seat-fill( |$)/)
    expect(row('Casual five stack').querySelector('[data-arriving]')).toBeNull()
  })

  it('drops a Squad that becomes Ready or closes, and its count with it', async () => {
    await renderLive()

    serverRooms = serverRooms.filter((squad) => squad.id !== openSquad.id)
    sendFromServer({
      type: 'room_removed',
      payload: { roomId: openSquad.id, roomCode: openSquad.code },
    })

    await waitFor(() => expect(screen.queryByText('Ranked grind')).not.toBeInTheDocument())
    expect(column()).toEqual({ heading: '1 open squad', names: ['Casual five stack'] })
  })

  it('invites to create the first Squad once the last one goes', async () => {
    serverRooms = [openSquad]
    await renderLive()

    serverRooms = []
    sendFromServer({
      type: 'room_removed',
      payload: { roomId: openSquad.id, roomCode: openSquad.code },
    })

    expect(await screen.findByText('No open squads right now')).toBeInTheDocument()
  })
})

describe('game page — no Squad open', () => {
  it('draws as many empty seats as the game’s default size, and invites to create', async () => {
    serverRooms = [fullSquad]
    renderColumn({ game: { ...gameLol, maxPlayers: 4 }, openSquadCount: 0 })

    expect(
      await screen.findByRole('heading', { level: 2, name: 'No open squads right now' })
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Create the first one. It shows up here right away for anyone who opens this page.'
      )
    ).toBeInTheDocument()
    expect(document.querySelectorAll('[data-rail-circle]')).toHaveLength(4)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create squad' })).toHaveAttribute(
      'href',
      '/squads?create=1&game=lol'
    )
  })
})

describe('game page — loading and failure', () => {
  it('shows a cached list at once, with no loading state', () => {
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(['squads'], { rooms: serverRooms })
    renderColumn({ queryClient })

    expect(screen.getByText('Ranked grind')).toBeInTheDocument()
    expect(screen.queryByTestId('live-squads-placeholder')).not.toBeInTheDocument()
  })

  it('holds the column’s place while a cold cache is read, with the create call usable', async () => {
    renderColumn()

    expect(screen.getByTestId('live-squads-placeholder')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('link', { name: 'Create squad' })).toBeInTheDocument()
    expect(await screen.findByText('Ranked grind')).toBeInTheDocument()
    expect(screen.queryByTestId('live-squads-placeholder')).not.toBeInTheDocument()
  })

  it('shows a failed read in the column, keeps the create call, and reads again on retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    onHttp('GET', '/api/rooms', () =>
      httpError(500, { error: 'INTERNAL_ERROR', message: 'Database is down' })
    )
    const { user } = renderColumn()

    const retry = await screen.findByRole('button', { name: /try again/i })
    expect(screen.getByRole('complementary', { name: 'Open squads' })).toContainElement(retry)
    expect(screen.getByRole('link', { name: 'Create squad' })).toBeInTheDocument()

    onHttp('GET', '/api/rooms', () => httpOk({ rooms: serverRooms }))
    await user.click(retry)

    expect(await screen.findByText('Ranked grind')).toBeInTheDocument()
  })
})

describe('game page — joining', () => {
  it('joins a player and takes them to the Lobby', async () => {
    onHttp('POST', '/api/rooms/:code/join', () => httpOk(joinResponse))
    const { user, navigation } = renderColumn()
    await screen.findByText('Ranked grind')

    await user.click(row('Ranked grind'))

    await waitFor(() => expect(navigation.history.location.pathname).toBe('/squads/ABC123'))
    expect(countHttpCalls('POST', '/api/rooms/:code/join')).toBe(1)
  })

  it('links a member straight to their Lobby', async () => {
    renderColumn()
    await screen.findByText('Casual five stack')

    expect(
      screen.getByRole('link', {
        name: 'Casual five stack — League of Legends, PT-BR, 3 of 4 players',
      })
    ).toHaveAttribute('href', '/squads/MEM111')
    expect(row('Casual five stack').querySelector('[data-viewer-seat]')).not.toBeNull()
  })

  it('asks a visitor to sign in for the Squad they chose, which the return opens', async () => {
    const { user } = renderColumn({ guest: true })
    await screen.findByText('Ranked grind')

    await user.click(row('Ranked grind'))
    const prompt = await screen.findByRole('dialog', {}, { timeout: 5000 })
    await user.click(within(prompt).getByRole('button', { name: /discord/i }))

    expect(countHttpCalls('POST', '/api/rooms/:code/join')).toBe(0)
    expect(authStore.signInSocialCalls).toEqual([
      { provider: 'discord', callbackURL: `${window.location.origin}/squads?join=ABC123` },
    ])
  })

  it('does not join a full Squad', async () => {
    const full: Squad = { ...openSquad, memberCount: 5, memberPreview: previewMembers(5) }
    serverRooms = [full]
    const { user } = renderColumn()
    await screen.findByText('Ranked grind')

    expect(row('Ranked grind')).toHaveAttribute('aria-disabled', 'true')
    await user.click(row('Ranked grind'))
    expect(countHttpCalls('POST', '/api/rooms/:code/join')).toBe(0)
  })
})
