/** The Lobby's offer of Discord Notices (issue #261): when it shows, to whom, and what answers it. */

import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DiscordNoticesStatusDto } from '@squadzr/schemas'
import { loadDocument } from '@/lib/load-document'
import {
  INSTALL_URL,
  noticesOff,
  noticesOn,
  noticesUnavailable,
  serveNoticesStatus,
} from './discord-notices-api'
import { lobbySnapshot, lobbySquad, lobbySquadResponse, readyLobbySnapshot } from './fixtures'
import { renderSquadsFlow, type RenderSquadsFlowOptions } from './harness'
import { countHttpCalls, httpError, httpOk, onHttp } from './http-router'
import { openLatestWebSocket, sendFromServer } from './ws-flows'
import { latestWebSocket } from './ws-mock'

vi.mock('@/lib/load-document', () => ({ loadDocument: vi.fn() }))

const NOTICES = '/api/discord-notices'
const LOBBY = `/squads/${lobbySquad.code}`
const { discordLink: _link, discordCall: _call, ...publicSquad } = lobbySquad

const offer = () => screen.queryByRole('complementary', { name: 'Discord notices' })
const statusReads = () => countHttpCalls('GET', NOTICES)

/** Lets time pass on the page, and whatever it started settle. */
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

/** Opens the Lobby as a member and lets its first snapshot in. */
async function openLobby(options?: RenderSquadsFlowOptions, snapshot = lobbySnapshot()) {
  const flow = renderSquadsFlow(LOBBY, options)
  await screen.findByRole('heading', { name: lobbySquad.name })
  openLatestWebSocket()
  sendFromServer({ type: 'room_snapshot', payload: snapshot })
  return flow
}

/** Opens the Lobby and stays until the offer shows. */
async function openLobbyWithOffer(options?: RenderSquadsFlowOptions) {
  const flow = await openLobby(options)
  await pass(5_000)
  await waitFor(() => expect(offer()).toBeVisible())
  return {
    ...flow,
    press: (name: string) => flow.user.click(within(offer()!).getByRole('button', { name })),
  }
}

function showTab(visibility: DocumentVisibilityState) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visibility)
  act(() => void document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
}

beforeEach(() => {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
  })
  window.localStorage.clear()
  window.sessionStorage.clear()
  vi.mocked(loadDocument).mockClear()
  onHttp('GET', '/api/rooms/:code', () => httpOk(lobbySquadResponse))
  onHttp('GET', '/api/rooms/:code/messages', () => httpOk({ items: [], hasMore: false }))
  serveNoticesStatus(noticesOff)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('when the notices offer shows', () => {
  it('comes after 5 seconds in the Lobby, and reads the status only then', async () => {
    await openLobby()
    await pass(4_000)
    expect(statusReads()).toBe(0)
    expect(offer()).not.toBeInTheDocument()

    await pass(1_000)

    await waitFor(() => expect(offer()).toBeVisible())
    expect(statusReads()).toBe(1)
  })

  it('counts only the time the tab is visible', async () => {
    await openLobby()
    await pass(3_000)
    showTab('hidden')
    await pass(60_000)
    showTab('visible')
    await pass(1_000)
    expect(statusReads()).toBe(0)

    await pass(1_500)

    await waitFor(() => expect(offer()).toBeVisible())
  })

  it('does not start the time again on a new snapshot or a reconnect', async () => {
    await openLobby()
    await pass(1_500)
    const first = latestWebSocket()
    act(() => first.close(1006))
    await pass(3_000)
    expect(latestWebSocket()).not.toBe(first)
    openLatestWebSocket()
    sendFromServer({ type: 'room_snapshot', payload: lobbySnapshot() })

    await pass(500)

    await waitFor(() => expect(offer()).toBeVisible())
  })

  it('starts the time again in each visit', async () => {
    const first = await openLobby()
    await pass(4_000)
    first.unmount()

    await openLobby()
    await pass(4_000)

    expect(offer()).not.toBeInTheDocument()
  })

  it('starts the time again when the person goes straight to another Squad', async () => {
    const other = {
      ...lobbySquad,
      id: 'aaaaaaaa-0000-4000-8000-000000000009',
      code: 'OTHER1',
      name: 'Other squad',
    }
    onHttp('GET', '/api/rooms/:code', ({ params }) =>
      httpOk(
        params.code === other.code ? { ...lobbySquadResponse, room: other } : lobbySquadResponse
      )
    )
    const { navigation } = await openLobby()
    await pass(4_000)

    act(() => navigation.router.push(`/squads/${other.code}`))
    await screen.findByRole('heading', { name: other.name })
    openLatestWebSocket()
    const snapshot = lobbySnapshot()
    sendFromServer({
      type: 'room_snapshot',
      payload: { ...snapshot, room: { ...snapshot.room, ...other } },
    })
    await pass(3_000)
    expect(statusReads()).toBe(0)

    await pass(2_500)
    await waitFor(() => expect(offer()).toBeVisible())
  })

  it.each(['the chat', 'a dialog'])(
    'waits until %s closes, and steps aside for it',
    async (what) => {
      const { user } = await openLobby({ shell: true })
      const opener = what === 'the chat' ? 'Chat' : 'Create squad'
      const open = async () => {
        await user.click(screen.getAllByRole('button', { name: opener })[0]!)
        await screen.findByRole('dialog')
      }
      const close = async () => {
        const dialog = within(screen.getByRole('dialog'))
        await user.click(dialog.getByRole('button', { name: /^Close/ }))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      }

      await open()
      await pass(6_000)
      expect(offer()).not.toBeInTheDocument()
      await close()
      await waitFor(() => expect(offer()).toBeVisible())

      await open()
      await waitFor(() => expect(offer()).not.toBeInTheDocument())
      await close()
      await waitFor(() => expect(offer()).toBeVisible())
    }
  )
})

describe('who gets the notices offer', () => {
  it.each<[string, DiscordNoticesStatusDto]>([
    ['never had notices', noticesOff],
    ['was refused by Discord', { ...noticesOff, disabledReason: 'refused' }],
  ])('is for a member who %s', async (_, status) => {
    serveNoticesStatus(status)
    await openLobbyWithOffer()
  })

  it.each<[string, DiscordNoticesStatusDto]>([
    ['turned them off', { ...noticesOff, disabledReason: 'user' }],
    ['has them on', noticesOn],
    ['is on a server that sends none', noticesUnavailable],
  ])('is not for a member who %s', async (_, status) => {
    serveNoticesStatus(status)
    await openLobby()
    await pass(5_000)

    await waitFor(() => expect(statusReads()).toBe(1))
    await pass(1_000)
    expect(offer()).not.toBeInTheDocument()
  })

  it('stays away while the status cannot be read', async () => {
    onHttp('GET', NOTICES, () => httpError(500, { error: 'INTERNAL_ERROR', message: 'failed' }))
    await openLobby()
    await pass(6_000)

    expect(offer()).not.toBeInTheDocument()
  })

  it('is not for a non-member, who is not even asked about', async () => {
    onHttp('GET', '/api/rooms/:code', () => httpOk({ room: publicSquad }))
    renderSquadsFlow(LOBBY, {
      user: { id: 'user-7', name: 'Outsider', email: 'o@squadzr.test', image: null },
    })
    await screen.findByRole('button', { name: 'Join squad' })
    await pass(6_000)

    expect(offer()).not.toBeInTheDocument()
    expect(statusReads()).toBe(0)
  })

  it('is not for a Ready Squad', async () => {
    await openLobby({}, readyLobbySnapshot())
    await pass(6_000)

    expect(offer()).not.toBeInTheDocument()
    expect(statusReads()).toBe(0)
  })
})

describe('the notices offer on screen', () => {
  it('is announced once and takes no focus', async () => {
    const { user } = await openLobbyWithOffer()
    const announcement = screen.getByText('Know the moment your squad fills up', { selector: 'p' })

    expect(announcement).toHaveAttribute('role', 'status')
    expect(document.body).toHaveFocus()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // A dialog that covers the offer does not make it speak again: the words never leave the region.
    await user.click(screen.getByRole('button', { name: 'Chat' }))
    await waitFor(() => expect(offer()).not.toBeInTheDocument())
    expect(announcement).toHaveTextContent('Know the moment your squad fills up')
  })

  it('leaves when the Squad becomes Ready, which is no answer', async () => {
    const first = await openLobbyWithOffer()

    sendFromServer({ type: 'room_snapshot', payload: readyLobbySnapshot() })
    await waitFor(() => expect(offer()).not.toBeInTheDocument())
    first.unmount()

    await openLobbyWithOffer()
  })

  it('leaves when the person comes back with notices turned on elsewhere', async () => {
    await openLobbyWithOffer()

    showTab('hidden')
    serveNoticesStatus(noticesOn)
    showTab('visible')

    await waitFor(() => expect(offer()).not.toBeInTheDocument())
  })
})

describe('the answer to the notices offer', () => {
  it('given in another tab closes the offer in this one', async () => {
    await openLobbyWithOffer()

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'squadzr:discord-notices:offer-answered',
          newValue: 'true',
        })
      )
    })

    await waitFor(() => expect(offer()).not.toBeInTheDocument())
  })

  type Flow = Awaited<ReturnType<typeof openLobbyWithOffer>>

  it.each<[string, (flow: Flow) => Promise<void>]>([
    ['Close', ({ press }) => press('Close')],
    ['Not now', ({ press }) => press('Not now')],
    ['Turn on notices', ({ press }) => press('Turn on notices')],
    [
      'Escape inside it',
      async ({ user }) => {
        within(offer()!).getByRole('button', { name: 'Not now' }).focus()
        await user.keyboard('{Escape}')
      },
    ],
  ])('%s is remembered: no offer and no read in the next Lobby', async (_, answer) => {
    const first = await openLobbyWithOffer()
    await answer(first)
    await waitFor(() => expect(offer()).not.toBeInTheDocument())
    first.unmount()

    const reads = statusReads()
    await openLobby()
    await pass(6_000)

    expect(offer()).not.toBeInTheDocument()
    expect(statusReads()).toBe(reads)
  })

  it('is not given by Escape elsewhere on the page', async () => {
    const { user } = await openLobbyWithOffer()

    await user.keyboard('{Escape}')

    expect(offer()).toBeVisible()
  })

  it('is not given by leaving the Lobby', async () => {
    const first = await openLobbyWithOffer()
    first.unmount()

    await openLobbyWithOffer()
  })

  it('is never asked for on a browser that blocks its storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    await openLobby()
    await pass(6_000)

    expect(offer()).not.toBeInTheDocument()
    expect(statusReads()).toBe(0)
  })
})

describe('turning notices on from the offer', () => {
  it("opens Discord's page straight away, with a state for the return to Settings", async () => {
    const { press, navigation } = await openLobbyWithOffer()

    await press('Turn on notices')

    const opened = new URL(vi.mocked(loadDocument).mock.lastCall![0])
    const state = opened.searchParams.get('state')
    opened.searchParams.delete('state')
    expect(opened.href).toBe(new URL(INSTALL_URL).href)
    expect(Object.values({ ...window.sessionStorage })).toContain(state)
    expect(navigation.calls).toEqual([])
  })

  it('opens Settings when the browser cannot keep the state', async () => {
    const { press, navigation } = await openLobbyWithOffer()
    const setItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, ...entry) {
      if (this === window.sessionStorage) throw new DOMException('full', 'QuotaExceededError')
      setItem.apply(this, entry)
    })

    await press('Turn on notices')

    expect(loadDocument).not.toHaveBeenCalled()
    expect(navigation.calls).toEqual([{ method: 'push', href: '/settings' }])
  })
})
