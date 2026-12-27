/**
 * The Lobby's offer of Discord Notices (issue #261): who sees it, when, where, and how it goes away.
 *
 * An offer known when the Lobby paints is rendered twice, each copy hidden by CSS at the widths of the
 * other: below the seats on the single-column Lobby, and below the panels beside the cover. The suite has
 * no stylesheet, so it finds both.
 */

import { act, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { DiscordNoticesStatusDto } from '@squadzr/schemas'
import { deferred } from './deferred'
import {
  noticesOff,
  noticesOn,
  noticesUnavailable,
  serveNoticesStatus,
} from './discord-notices-api'
import { lobbySnapshot, lobbySquad, lobbySquadResponse, readyLobbySnapshot } from './fixtures'
import { createTestQueryClient, renderSquadsFlow, type RenderSquadsFlowOptions } from './harness'
import { countHttpCalls, httpError, httpOk, onHttp, type MockHttpResponse } from './http-router'
import { openLatestWebSocket, sendFromServer } from './ws-flows'

const LOBBY = `/squads/${lobbySquad.code}`
const { discordLink: _link, discordCall: _call, ...publicSquad } = lobbySquad

const offers = () => screen.queryAllByRole('complementary', { name: 'Discord notices' })

const follows = (earlier: Element, later: Element) =>
  Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING)

/** Where each offer sits among the Lobby's panels. */
const places = () => {
  const seats = screen.getByRole('region', { name: 'Members' })
  const invite = screen.getByRole('region', { name: 'Discord invite' })
  return offers().map((offer) =>
    follows(invite, offer) ? 'end' : follows(seats, offer) ? 'below the seats' : 'above'
  )
}

/** The cache of a browser whose page came with the status, as the layout sends it. */
function clientKnowing(status: DiscordNoticesStatusDto) {
  const queryClient = createTestQueryClient()
  queryClient.setQueryData(['discord-notices', 'user-1'], status)
  return queryClient
}

beforeEach(() => {
  document.cookie = 'squadzr-notices-offer=; path=/; max-age=0'
  onHttp('GET', '/api/rooms/:code', () => httpOk(lobbySquadResponse))
})

/** Opens the Lobby as a member and lets its first snapshot in. */
async function openLobby(snapshot = lobbySnapshot(), options?: RenderSquadsFlowOptions) {
  const flow = renderSquadsFlow(LOBBY, options)
  await screen.findByText(lobbySquad.name)
  openLatestWebSocket()
  sendFromServer({ type: 'room_snapshot', payload: snapshot })
  return flow
}

const statusWasRead = () =>
  waitFor(() => expect(countHttpCalls('GET', '/api/discord-notices')).toBe(1))

describe('the notices offer in the Lobby', () => {
  it.each<[string, DiscordNoticesStatusDto['disabledReason']]>([
    ['never turned them on', null],
    ['turned them off', 'user'],
    ['was refused by Discord', 'refused'],
  ])('leads a member who %s to Settings', async (_, disabledReason) => {
    serveNoticesStatus({ ...noticesOff, disabledReason })
    const { user, navigation } = await openLobby()

    await user.click(await screen.findByRole('link', { name: 'Turn on notices' }))

    expect(navigation.calls).toEqual([{ method: 'push', href: '/settings' }])
  })

  it('is in place with the first paint of the Lobby, before the snapshot, and stays there', async () => {
    renderSquadsFlow(LOBBY, { queryClient: clientKnowing(noticesOff) })
    await screen.findByText(lobbySquad.name)

    expect(places()).toEqual(['below the seats', 'end'])
    const [first] = offers()
    openLatestWebSocket()
    sendFromServer({ type: 'room_snapshot', payload: lobbySnapshot() })
    await screen.findByText('2/3 players')

    expect(places()).toEqual(['below the seats', 'end'])
    expect(offers()[0]).toBe(first)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('goes to the end of the page when the status arrives after the Lobby painted', async () => {
    serveNoticesStatus(noticesOff)
    await openLobby()
    await screen.findByRole('link', { name: 'Turn on notices' })

    expect(places()).toEqual(['end'])
  })

  it('keeps its place, out of sight, when notices turn on elsewhere', async () => {
    const queryClient = clientKnowing(noticesOff)
    await openLobby(lobbySnapshot(), { queryClient })
    const [first] = offers()

    act(() => queryClient.setQueryData(['discord-notices', 'user-1'], noticesOn))

    await waitFor(() => expect(first).toHaveClass('invisible'))
    expect(first).toBeInTheDocument()
  })

  it.each([
    ['notices are on', noticesOn],
    ['this server sends none', noticesUnavailable],
  ])('is hidden when %s', async (_, status) => {
    serveNoticesStatus(status)
    await openLobby()

    await statusWasRead()
    await screen.findByText('2/3 players')
    expect(offers()).toEqual([])
  })

  it('is hidden while the status is unknown, and when it cannot be read', async () => {
    const status = deferred<MockHttpResponse>()
    onHttp('GET', '/api/discord-notices', () => status.promise)
    await openLobby()

    await statusWasRead()
    expect(offers()).toEqual([])

    await act(async () =>
      status.resolve(httpError(500, { error: 'INTERNAL_ERROR', message: 'failed' }))
    )
    expect(offers()).toEqual([])
  })

  it('never shows in a Squad whose details say it is full, before the snapshot either', async () => {
    const full = { ...lobbySquadResponse.room, maxPlayers: 1 }
    onHttp('GET', '/api/rooms/:code', () => httpOk({ ...lobbySquadResponse, room: full }))
    renderSquadsFlow(LOBBY, { queryClient: clientKnowing(noticesOff) })
    await screen.findByText(lobbySquad.name)

    expect(offers()).toEqual([])
    openLatestWebSocket()
    sendFromServer({ type: 'room_snapshot', payload: readyLobbySnapshot() })

    await screen.findByRole('heading', { name: "Let's go to Discord" })
    expect(offers()).toEqual([])
  })

  it('leaves when the Squad becomes Ready', async () => {
    await openLobby(lobbySnapshot(), { queryClient: clientKnowing(noticesOff) })
    expect(offers()).toHaveLength(2)

    sendFromServer({ type: 'room_snapshot', payload: readyLobbySnapshot() })

    await waitFor(() => expect(offers()).toEqual([]))
  })

  it('is hidden for a non-member, who is not even asked about', async () => {
    onHttp('GET', '/api/rooms/:code', () => httpOk({ room: publicSquad }))
    serveNoticesStatus(noticesOff)
    renderSquadsFlow(LOBBY, {
      user: { id: 'user-7', name: 'Outsider', email: 'o@squadzr.test', image: null },
    })

    await screen.findByRole('button', { name: 'Join squad' })
    expect(offers()).toEqual([])
    expect(countHttpCalls('GET', '/api/discord-notices')).toBe(0)
  })

  it('stays dismissed on this browser, and stops asking for the status', async () => {
    serveNoticesStatus(noticesOff)
    const first = await openLobby()

    await first.user.click(await screen.findByRole('button', { name: 'Dismiss' }))
    expect(offers()).toEqual([])
    first.unmount()

    await openLobby()
    await screen.findByText('2/3 players')
    expect(offers()).toEqual([])
    expect(countHttpCalls('GET', '/api/discord-notices')).toBe(1)
  })
})
