/**
 * Deleting the account from Settings (issue #265): the confirmation, the way out after it, the Owner, a
 * failure, and the socket the server closes as it answers. The page renders inside the app shell, whose
 * sidebar owns a socket, as it does for every signed-in viewer.
 */

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SESSION_ENDED_CLOSE_CODE } from '@squadzr/schemas/ws'
import { reloadAfterSessionEnded } from '@/lib/realtime-update'
import { deferred } from './deferred'
import { noticesOff, serveNoticesStatus } from './discord-notices-api'
import { renderSquadsFlow, type RenderSquadsFlowOptions } from './harness'
import {
  countHttpCalls,
  httpError,
  httpOk,
  onHttp,
  type MockHttpHandler,
  type MockHttpResponse,
} from './http-router'
import { authStore, signInAsFakeUser } from './stubs'
import { latestWebSocket } from './ws-mock'
import { openLatestWebSocket } from './ws-flows'

const ACCOUNT = '/api/users/me'
const PROFILE = '/api/users/:id/profile'
const UNCONFIRMED = 'We could not confirm the deletion. Check your connection and try again.'

const originalLocation = window.location

function stubReload() {
  const reload = vi.fn()
  Object.defineProperty(window, 'location', {
    value: { ...originalLocation, reload },
    configurable: true,
    writable: true,
  })
  return reload
}

const apiError = (status: number, error: string) => httpError(status, { error, message: error })
const accountIsGone = () => onHttp('GET', PROFILE, () => apiError(404, 'USER_NOT_FOUND'))
const accountIsThere = () =>
  onHttp('GET', PROFILE, () =>
    httpOk({
      profile: {
        id: 'user-1',
        name: 'Caio',
        image: null,
        memberSince: '2026-01-01T00:00:00.000Z',
        completedSquads: 0,
        gamesPlayed: 0,
        lastSquad: null,
        topGames: [],
      },
    })
  )
/** The server answers, and the browser tells this tab's sockets first. */
const deletedWithSocketFirst: MockHttpHandler = () => {
  act(() => latestWebSocket().close(SESSION_ENDED_CLOSE_CODE))
  authStore.user = null
  return httpOk({ success: true })
}

const trigger = () => screen.getByRole('button', { name: 'Delete account' })
const confirmButton = () =>
  within(screen.getByRole('dialog')).getByRole('button', { name: /Delete account|Deleting/ })
const wordField = () => screen.getByRole('textbox', { name: 'Type DELETE to confirm' })

async function openDialog(options: RenderSquadsFlowOptions = {}) {
  const flow = renderSquadsFlow('/settings', { shell: true, ...options })
  openLatestWebSocket()
  await flow.user.click(trigger())
  await screen.findByRole('dialog', { name: 'Delete account' })
  return flow
}

async function confirmDeletion(options?: RenderSquadsFlowOptions) {
  const flow = await openDialog(options)
  await flow.user.type(wordField(), 'DELETE')
  await flow.user.click(confirmButton())
  return flow
}

beforeEach(() => {
  Object.defineProperty(window, 'location', {
    value: originalLocation,
    configurable: true,
    writable: true,
  })
  onHttp('GET', '/api/rooms', () => httpOk({ rooms: [] }))
  onHttp('GET', '/api/rooms/my', () => httpOk({ hosted: [], joined: [] }))
  onHttp('GET', '/api/notifications', () => httpOk({ notifications: [] }))
  serveNoticesStatus(noticesOff)
})

describe('Deleting the account, the confirmation', () => {
  it('says what goes, what stays, whose squads close and how to remove the bot', async () => {
    await openDialog()

    const dialog = screen.getByRole('dialog', { name: 'Delete account' })
    expect(dialog).toHaveTextContent('This cannot be undone.')
    expect(dialog).toHaveTextContent('The squads you host, for everyone in them')
    expect(dialog).toHaveTextContent('notifications other people already got')
    expect(dialog).toHaveTextContent('it stays on your Discord until you remove it')
    expect(dialog).toHaveTextContent('User Settings → Authorized Apps')
    expect(within(dialog).getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
      'href',
      '/privacy'
    )
  })

  it('unlocks the button only for the whole word, in any letter case', async () => {
    const { user } = await openDialog()
    expect(confirmButton()).toBeDisabled()

    await user.type(wordField(), 'DELET')
    expect(confirmButton()).toBeDisabled()
    await user.type(wordField(), '{Enter}')
    expect(countHttpCalls('DELETE', ACCOUNT)).toBe(0)

    await user.clear(wordField())
    await user.type(wordField(), ' delete ')
    expect(confirmButton()).toBeEnabled()
  })

  it('forgets the word and gives the focus back when it is closed', async () => {
    const { user } = await openDialog()
    await user.type(wordField(), 'DELETE')
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(trigger()).toHaveFocus()
    await user.click(trigger())
    expect(await screen.findByRole('textbox')).toHaveValue('')
    expect(countHttpCalls('DELETE', ACCOUNT)).toBe(0)
  })
})

describe('Deleting the account, the way out', () => {
  it('leaves for the landing as a sign-out does, with no data left and no reload', async () => {
    const reload = stubReload()
    onHttp('DELETE', ACCOUNT, deletedWithSocketFirst)
    const { navigation, queryClient } = await confirmDeletion()

    await waitFor(() =>
      expect(navigation.calls.slice(-2)).toEqual([
        { method: 'push', href: '/' },
        { method: 'refresh' },
      ])
    )
    // The shell reads the public board again, now as a visitor. Nothing of the viewer is left.
    expect(queryClient.getQueryCache().getAll()).toMatchObject([{ queryKey: ['squads'] }])
    expect(screen.queryByText('Caio')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()

    // A later session of this tab is told again when it ends.
    reloadAfterSessionEnded()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('sends one request for a repeated Enter and stays open until the answer', async () => {
    const answer = deferred<MockHttpResponse>()
    onHttp('DELETE', ACCOUNT, () => answer.promise)
    const { user, navigation } = await openDialog()
    await user.type(wordField(), 'DELETE')
    const form = wordField().closest('form') as HTMLFormElement

    act(() => {
      fireEvent.submit(form)
      fireEvent.submit(form)
    })
    expect(await screen.findByRole('button', { name: 'Deleting…' })).toBeInTheDocument()
    await user.keyboard('{Enter}{Escape}')

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(countHttpCalls('DELETE', ACCOUNT)).toBe(1)
    await act(async () => answer.resolve(httpOk({ success: true })))
    await waitFor(() => expect(navigation.history.location.pathname).toBe('/'))
    expect(countHttpCalls('DELETE', ACCOUNT)).toBe(1)
  })

  it.each([
    ['the answer was lost', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['another tab deleted it first', () => apiError(401, 'UNAUTHORIZED')],
  ] as const)('also leaves when %s and the account is gone', async (_case, answer) => {
    const reload = stubReload()
    accountIsGone()
    onHttp('DELETE', ACCOUNT, () => {
      act(() => latestWebSocket().close(SESSION_ENDED_CLOSE_CODE))
      return answer()
    })
    const { navigation } = await confirmDeletion()

    await waitFor(() => expect(navigation.calls).toContainEqual({ method: 'push', href: '/' }))
    expect(reload).not.toHaveBeenCalled()
  })
})

describe('Deleting the account, refused or failed', () => {
  it('tells the Owner why in the row, with nothing to press', () => {
    renderSquadsFlow('/settings', {
      shell: true,
      user: { id: 'o', name: 'Ana', email: 'a@s.test', image: null, role: 'owner' },
    })

    const row = screen.getByRole('region', { name: 'Delete account' })
    expect(row).toHaveTextContent('You are the owner of Squadzr')
    expect(within(row).queryByRole('button')).not.toBeInTheDocument()
  })

  it('tells a person who became the Owner meanwhile why in the dialog', async () => {
    onHttp('DELETE', ACCOUNT, () => apiError(422, 'OWNER_CANNOT_DELETE_ACCOUNT'))
    const { navigation } = await confirmDeletion()

    expect(await screen.findByRole('alert')).toHaveTextContent('You are the owner of Squadzr')
    expect(navigation.history.location.pathname).toBe('/settings')
  })

  it.each([
    ['a server error', () => apiError(500, 'INTERNAL_ERROR'), UNCONFIRMED],
    ['no network', () => Promise.reject(new TypeError('Failed to fetch')), UNCONFIRMED],
    ['an ended session', () => apiError(401, 'UNAUTHORIZED'), 'Your session ended.'],
  ] as const)(
    'keeps the dialog and the word after %s, and can try again',
    async (_case, answer, text) => {
      accountIsThere()
      onHttp('DELETE', ACCOUNT, answer)
      const { user, navigation } = await confirmDeletion()

      expect(await screen.findByRole('alert')).toHaveTextContent(text)
      expect(wordField()).toHaveValue('DELETE')
      expect(navigation.history.location.pathname).toBe('/settings')

      onHttp('DELETE', ACCOUNT, () => httpOk({ success: true }))
      await user.click(confirmButton())
      await waitFor(() => expect(navigation.history.location.pathname).toBe('/'))
    }
  )

  it('claims nothing when the account cannot be checked either', async () => {
    onHttp('GET', PROFILE, () => Promise.reject(new TypeError('Failed to fetch')))
    onHttp('DELETE', ACCOUNT, () => Promise.reject(new TypeError('Failed to fetch')))
    const { navigation } = await confirmDeletion()

    expect(await screen.findByRole('alert')).toHaveTextContent(UNCONFIRMED)
    expect(navigation.history.location.pathname).toBe('/settings')
  })

  it('reloads after a failure when the session did end, and on a later end', async () => {
    const reload = stubReload()
    accountIsThere()
    onHttp('DELETE', ACCOUNT, () => {
      act(() => latestWebSocket().close(SESSION_ENDED_CLOSE_CODE))
      return apiError(401, 'UNAUTHORIZED')
    })
    await confirmDeletion()

    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
  })
})

describe('Delete account, after another tab signed in as someone else', () => {
  const OTHER = { id: 'user-other', name: 'Bruno', email: 'bruno@squadzr.test', image: null }

  it('names the person on screen, and says so when the server deleted nobody', async () => {
    const asked: (string | null)[] = []
    onHttp('DELETE', ACCOUNT, ({ query }) => {
      asked.push(query.get('expectedUserId'))
      return apiError(409, 'ACCOUNT_CHANGED')
    })
    accountIsGone()
    const { user } = await openDialog()
    await user.type(wordField(), 'DELETE')

    signInAsFakeUser(OTHER)
    await user.click(confirmButton())

    expect(await screen.findByText(/Nothing was deleted/)).toBeInTheDocument()
    expect(asked).toEqual(['user-1'])
  })

  it('does not carry the open dialog and its typed word over to the other person', async () => {
    const { user } = await openDialog()
    await user.type(wordField(), 'DELETE')

    signInAsFakeUser(OTHER)
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(trigger())
    expect(wordField()).toHaveValue('')
  })
})

it('marks every way out as unavailable while the account is being deleted', async () => {
  const answer = deferred<MockHttpResponse>()
  onHttp('DELETE', ACCOUNT, () => answer.promise)
  accountIsThere()
  const { user } = await openDialog()
  await user.type(wordField(), 'DELETE')
  await user.click(confirmButton())

  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getByRole('button', { name: 'Close' })).toHaveAttribute('aria-disabled', 'true')
  expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveAttribute('aria-disabled', 'true')
  await user.click(dialog.getByRole('button', { name: 'Close' }))
  expect(screen.getByRole('dialog')).toBeInTheDocument()

  await act(async () => answer.resolve(httpError(500, { error: 'INTERNAL_ERROR', message: 'x' })))
  expect(await screen.findByText(UNCONFIRMED)).toBeInTheDocument()
  expect(dialog.getByRole('button', { name: 'Close' })).not.toHaveAttribute('aria-disabled', 'true')
})
