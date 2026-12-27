/** The Lobby's offer of Discord Notices (issue #261): who sees it, when, and how it goes away. */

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
import { renderSquadsFlow, type RenderSquadsFlowOptions } from './harness'
import { countHttpCalls, httpError, httpOk, onHttp, type MockHttpResponse } from './http-router'
import { openLatestWebSocket, sendFromServer } from './ws-flows'

const LOBBY = `/squads/${lobbySquad.code}`
const { discordLink: _link, discordCall: _call, ...publicSquad } = lobbySquad

const offer = () => screen.queryByRole('complementary', { name: 'Discord notices' })

beforeEach(() => {
  window.localStorage.clear()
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

  it('is not a dialog, and comes after the seats and the invite, so nothing above it moves', async () => {
    serveNoticesStatus(noticesOff)
    await openLobby()
    await screen.findByRole('link', { name: 'Turn on notices' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const invite = screen.getByRole('region', { name: 'Discord invite' })
    expect(
      invite.compareDocumentPosition(offer() as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it.each([
    ['notices are on', noticesOn],
    ['this server sends none', noticesUnavailable],
  ])('is hidden when %s', async (_, status) => {
    serveNoticesStatus(status)
    await openLobby()

    await statusWasRead()
    await screen.findByText('2/3 players')
    expect(offer()).not.toBeInTheDocument()
  })

  it('is hidden while the status is unknown, and when it cannot be read', async () => {
    const status = deferred<MockHttpResponse>()
    onHttp('GET', '/api/discord-notices', () => status.promise)
    await openLobby()

    await statusWasRead()
    expect(offer()).not.toBeInTheDocument()

    await act(async () =>
      status.resolve(httpError(500, { error: 'INTERNAL_ERROR', message: 'failed' }))
    )
    expect(offer()).not.toBeInTheDocument()
  })

  it('never shows before the snapshot says the Squad is still open', async () => {
    serveNoticesStatus(noticesOff)
    renderSquadsFlow(LOBBY)
    await screen.findByText(lobbySquad.name)

    expect(offer()).not.toBeInTheDocument()
    openLatestWebSocket()
    sendFromServer({ type: 'room_snapshot', payload: readyLobbySnapshot() })

    await screen.findByRole('heading', { name: "Let's go to Discord" })
    expect(offer()).not.toBeInTheDocument()
    expect(countHttpCalls('GET', '/api/discord-notices')).toBe(0)
  })

  it('leaves when the Squad becomes Ready', async () => {
    serveNoticesStatus(noticesOff)
    await openLobby()
    await screen.findByRole('link', { name: 'Turn on notices' })

    sendFromServer({ type: 'room_snapshot', payload: readyLobbySnapshot() })

    await waitFor(() => expect(offer()).not.toBeInTheDocument())
  })

  it('is hidden for a non-member, who is not even asked about', async () => {
    onHttp('GET', '/api/rooms/:code', () => httpOk({ room: publicSquad }))
    serveNoticesStatus(noticesOff)
    renderSquadsFlow(LOBBY, {
      user: { id: 'user-7', name: 'Outsider', email: 'o@squadzr.test', image: null },
    })

    await screen.findByRole('button', { name: 'Join squad' })
    expect(offer()).not.toBeInTheDocument()
    expect(countHttpCalls('GET', '/api/discord-notices')).toBe(0)
  })

  it('stays dismissed on this browser, and stops asking for the status', async () => {
    serveNoticesStatus(noticesOff)
    const first = await openLobby()

    await first.user.click(await screen.findByRole('button', { name: 'Dismiss' }))
    expect(offer()).not.toBeInTheDocument()
    first.unmount()

    await openLobby()
    await screen.findByText('2/3 players')
    expect(offer()).not.toBeInTheDocument()
    expect(countHttpCalls('GET', '/api/discord-notices')).toBe(1)
  })
})
