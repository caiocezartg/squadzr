/** The Lobby's offer of Discord Notices (issue #261): who sees it, when, where, and how it goes away. */

import { act, screen, waitFor, within } from '@testing-library/react'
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

const inviteCard = () => screen.getByRole('region', { name: 'Discord invite' })

/** The one offer of the page, which has to be the last thing in the locked invite card. */
function offerClosingTheCard(): HTMLElement {
  const [offer, ...others] = offers()
  expect(others).toEqual([])
  expect(within(inviteCard()).getByRole('complementary')).toBe(offer)
  const lastButton = within(inviteCard()).getAllByRole('button').at(-1)
  expect(offer).toContainElement(lastButton!)
  return offer!
}

/** The cache of a browser whose page came with the status, as the layout sends it. */
function clientKnowing(status: DiscordNoticesStatusDto, viewerId = 'user-1') {
  const queryClient = createTestQueryClient()
  queryClient.setQueryData(['discord-notices', viewerId], status)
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
    const queryClient = clientKnowing({ ...noticesOff, disabledReason })
    const { user, navigation } = await openLobby(lobbySnapshot(), { queryClient })

    await user.click(screen.getByRole('link', { name: 'Turn on notices' }))

    expect(navigation.calls).toEqual([{ method: 'push', href: '/settings' }])
  })

  it('closes the invite card from the first paint, before the snapshot, and stays there', async () => {
    renderSquadsFlow(LOBBY, { queryClient: clientKnowing(noticesOff) })
    await screen.findByText(lobbySquad.name)

    const offer = offerClosingTheCard()
    openLatestWebSocket()
    sendFromServer({ type: 'room_snapshot', payload: lobbySnapshot() })
    await screen.findByText('2/3 players')

    expect(offerClosingTheCard()).toBe(offer)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('waits for the next Lobby when the status arrives after this one painted', async () => {
    serveNoticesStatus(noticesOff)
    const queryClient = createTestQueryClient()
    const first = await openLobby(lobbySnapshot(), { queryClient })

    await waitFor(() =>
      expect(queryClient.getQueryData(['discord-notices', 'user-1'])).toEqual(noticesOff)
    )
    await screen.findByText('2/3 players')
    expect(offers()).toEqual([])
    first.unmount()

    await openLobby(lobbySnapshot(), { queryClient })
    offerClosingTheCard()
  })

  it('keeps its place, out of sight, when notices turn on elsewhere', async () => {
    const queryClient = clientKnowing(noticesOff)
    await openLobby(lobbySnapshot(), { queryClient })
    const offer = offerClosingTheCard()

    act(() => queryClient.setQueryData(['discord-notices', 'user-1'], noticesOn))

    await waitFor(() => expect(offer).toHaveClass('invisible'))
    expect(offer).toBeInTheDocument()
    expect(offer).not.toHaveClass('max-lg:hidden')
  })

  it.each([
    ['notices are on', noticesOn],
    ['this server sends none', noticesUnavailable],
  ])('is hidden when %s', async (_, status) => {
    serveNoticesStatus(status)
    await openLobby(lobbySnapshot(), { queryClient: clientKnowing(status) })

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
    offerClosingTheCard()

    sendFromServer({ type: 'room_snapshot', payload: readyLobbySnapshot() })

    await waitFor(() => expect(offers()).toEqual([]))
  })

  it('is hidden for a non-member, who is not even asked about', async () => {
    onHttp('GET', '/api/rooms/:code', () => httpOk({ room: publicSquad }))
    renderSquadsFlow(LOBBY, {
      queryClient: clientKnowing(noticesOff, 'user-7'),
      user: { id: 'user-7', name: 'Outsider', email: 'o@squadzr.test', image: null },
    })

    await screen.findByRole('button', { name: 'Join squad' })
    expect(offers()).toEqual([])
    expect(countHttpCalls('GET', '/api/discord-notices')).toBe(0)
  })

  it('goes when dismissed, and keeps its space only beside the cover', async () => {
    const { user } = await openLobby(lobbySnapshot(), { queryClient: clientKnowing(noticesOff) })
    const offer = offerClosingTheCard()

    await user.click(within(offer).getByRole('button', { name: 'Dismiss' }))

    // The suite has no stylesheet: these classes blank the row, and take it away below the `lg` columns.
    expect(offer).toHaveClass('invisible', 'max-lg:hidden')
  })

  it('stays dismissed on this browser, which stops asking for the status', async () => {
    const first = await openLobby(lobbySnapshot(), { queryClient: clientKnowing(noticesOff) })
    await first.user.click(screen.getByRole('button', { name: 'Dismiss' }))
    first.unmount()

    const reads = countHttpCalls('GET', '/api/discord-notices')
    await openLobby(lobbySnapshot(), { queryClient: clientKnowing(noticesOff) })
    await screen.findByText('2/3 players')
    expect(offers()).toEqual([])
    expect(countHttpCalls('GET', '/api/discord-notices')).toBe(reads)
  })
})
