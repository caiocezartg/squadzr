/**
 * The Settings page (issue #261): the account, the Discord Notices section in each state, and the return
 * from Discord. The page renders in the app shell's providers; HTTP answers from the route table.
 */

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { QueryClient } from '@tanstack/react-query'
import type { DiscordNoticesStatusDto } from '@squadzr/schemas'
import { getSession } from '@/lib/auth-client'
import { loadDocument } from '@/lib/load-document'
import { deferred } from './deferred'
import { boardSquads } from './fixtures'
import {
  INSTALL_URL,
  noticesOff,
  noticesOn,
  noticesUnavailable,
  serveNoticesStatus,
} from './discord-notices-api'
import { renderSquadsFlow, type RenderSquadsFlowOptions } from './harness'
import {
  countHttpCalls,
  getHttpLog,
  httpError,
  httpOk,
  onHttp,
  type MockHttpResponse,
} from './http-router'
import { settleNavigation } from './navigation'
import { authStore, signInAsFakeUser, signOutFakeUser, toastStore } from './stubs'

vi.mock('@/lib/load-document', () => ({ loadDocument: vi.fn() }))

const NOTICES = '/api/discord-notices'

beforeEach(() => {
  window.sessionStorage.clear()
  vi.mocked(loadDocument).mockClear()
})

const apiError = (status: number, error: string, retryAfterMs?: number) =>
  httpError(status, { error, message: error, ...(retryAfterMs && { retryAfterMs }) })

const answerActivation = (answer: () => MockHttpResponse | Promise<MockHttpResponse>) =>
  onHttp('POST', NOTICES, answer)

const activations = () =>
  getHttpLog()
    .filter(({ method, path }) => method === 'POST' && path === NOTICES)
    .map(({ body }) => body)

const button = (name: string | RegExp) => screen.findByRole('button', { name })

const theSwitch = () => screen.findByRole('switch', { name: 'Discord notices' })

/** Waits for the switch to rest where the server says notices are. */
async function switchIs(position: 'on' | 'off'): Promise<HTMLElement> {
  const found = await theSwitch()
  await waitFor(() => {
    expect(found).toHaveAttribute('aria-checked', String(position === 'on'))
    expect(found).toHaveAttribute('aria-busy', 'false')
  })
  return found
}

/** Turns the switch on where that leaves for Discord, and returns the state the page sent along. */
async function leaveForDiscord(): Promise<string> {
  const flow = renderSquadsFlow('/settings')
  await flow.user.click(await switchIs('off'))
  const href = vi.mocked(loadDocument).mock.lastCall?.[0] ?? ''
  flow.unmount()
  return new URL(href).searchParams.get('state') ?? ''
}

/** Comes back from Discord on a new document, as the redirect does. */
async function returnFromDiscord(
  status: DiscordNoticesStatusDto,
  query: string,
  options?: RenderSquadsFlowOptions
) {
  serveNoticesStatus(status)
  const state = await leaveForDiscord()
  return renderSquadsFlow(`/settings?${query}&state=${state}`, options)
}

describe('Settings, the account', () => {
  it('shows the name and the picture, read-only, and says they follow Discord', async () => {
    serveNoticesStatus(noticesOff)
    renderSquadsFlow('/settings', {
      user: {
        id: 'user-1',
        name: 'Caio Cezar',
        email: 'c@squadzr.test',
        image: 'https://cdn.discordapp.com/avatars/1/a.png',
      },
    })

    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    const account = screen.getByRole('region', { name: 'Account' })
    expect(account).toHaveTextContent('Caio Cezar')
    expect(account).toHaveTextContent('Name and picture come from Discord.')
    expect(account.querySelector('img')).not.toBeNull()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('asks a signed-out visitor to sign in, comes back here, and reads nothing', async () => {
    const { user } = renderSquadsFlow('/settings', { user: null })

    expect(screen.getByRole('heading', { name: 'Sign in to see your settings' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Sign in with Discord' }))

    expect(authStore.signInSocialCalls).toEqual([
      { provider: 'discord', callbackURL: `${window.location.origin}/settings` },
    ])
    expect(getHttpLog()).toEqual([])
  })

  it('has no account deletion yet', async () => {
    serveNoticesStatus(noticesOff)
    renderSquadsFlow('/settings')

    await switchIs('off')
    expect(screen.queryByText(/delete/i)).not.toBeInTheDocument()
  })
})

describe('Settings, Discord notices', () => {
  it('keeps what arrives and how to remove the bot in a closed disclosure, on or off', async () => {
    for (const status of [noticesOff, noticesOn]) {
      serveNoticesStatus(status)
      const { user, unmount } = renderSquadsFlow('/settings')

      const summary = await screen.findByText('What do I get?')
      const details = summary.closest('details') as HTMLDetailsElement
      expect(details.open).toBe(false)
      await user.click(summary)

      expect(details.open).toBe(true)
      expect(within(details).getAllByRole('listitem')).toHaveLength(3)
      // The owner closing the Squad sends nothing, so the page must not promise it.
      expect(details).toHaveTextContent('Your squad was closed by moderation or lost its host')
      expect(details).toHaveTextContent('Authorized Apps')
      unmount()
    }
  })

  it('holds its place while a cold cache reads the status, and shows no switch yet', async () => {
    const status = deferred<MockHttpResponse>()
    onHttp('GET', NOTICES, () => status.promise)
    renderSquadsFlow('/settings')

    expect(screen.getByTestId('discord-notices-skeleton')).toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()

    await act(async () => status.resolve(httpOk(noticesOn)))
    await switchIs('on')
    expect(screen.queryByTestId('discord-notices-skeleton')).not.toBeInTheDocument()
  })

  it('shows a cached status at once on a second visit, while it is read again', async () => {
    serveNoticesStatus(noticesOn)
    const first = renderSquadsFlow('/settings')
    await switchIs('on')
    first.unmount()
    await first.queryClient.invalidateQueries()
    onHttp('GET', NOTICES, () => new Promise(() => undefined))

    renderSquadsFlow('/settings', { queryClient: first.queryClient })

    expect(screen.getByRole('switch', { name: 'Discord notices' })).toBeChecked()
    expect(screen.queryByTestId('discord-notices-skeleton')).not.toBeInTheDocument()
  })

  it('is hidden when this server sends no notices', async () => {
    serveNoticesStatus(noticesUnavailable)
    renderSquadsFlow('/settings')

    await waitFor(() =>
      expect(screen.queryByTestId('discord-notices-skeleton')).not.toBeInTheDocument()
    )
    expect(screen.queryByText('Discord notices')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Account' })).toBeInTheDocument()
  })

  it('offers to read the status again when it cannot be read', async () => {
    onHttp('GET', NOTICES, () => apiError(500, 'INTERNAL_ERROR'))
    const { user } = renderSquadsFlow('/settings')

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your notices.')
    serveNoticesStatus(noticesOff)
    await user.click(await button('Try again'))

    await switchIs('off')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('sends a person who never had notices to Discord, and says so before the click', async () => {
    serveNoticesStatus(noticesOff)
    const { unmount } = renderSquadsFlow('/settings')
    expect(await theSwitch()).toHaveAccessibleDescription(/Turning it on opens Discord/)
    unmount()

    const state = await leaveForDiscord()

    expect(state).not.toBe('')
    expect(vi.mocked(loadDocument).mock.lastCall?.[0]).toBe(`${INSTALL_URL}&state=${state}`)
    expect(activations()).toEqual([])
  })

  it.each(['switch', 'button'] as const)(
    'explains a refusal in one sentence and goes back to Discord from its %s',
    async (role) => {
      serveNoticesStatus({ ...noticesOff, disabledReason: 'refused' })
      const { user } = renderSquadsFlow('/settings')

      expect(await screen.findByText(/Discord refused the bot's message/)).toBeInTheDocument()
      await switchIs('off')
      await user.click(
        screen.getByRole(role, { name: role === 'switch' ? 'Discord notices' : 'Add it again' })
      )

      expect(loadDocument).toHaveBeenCalledOnce()
      expect(activations()).toEqual([])
    }
  )

  it('turns notices the person turned off back on directly, with no code', async () => {
    serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
    answerActivation(() => httpOk(noticesOn))
    const { user } = renderSquadsFlow('/settings')
    expect(await theSwitch()).not.toHaveAccessibleDescription(/opens Discord/)

    await user.click(await switchIs('off'))

    await switchIs('on')
    expect(activations()).toEqual([{ locale: 'en' }])
    expect(loadDocument).not.toHaveBeenCalled()
  })

  it.each(['{Enter}', ' '])(
    'works by keyboard (%s): busy and off, then on, with focus',
    async (key) => {
      const answer = deferred<MockHttpResponse>()
      serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
      answerActivation(() => answer.promise)
      const { user } = renderSquadsFlow('/settings')
      const found = await switchIs('off')

      found.focus()
      await user.keyboard(key)
      await waitFor(() => expect(found).toHaveAttribute('aria-busy', 'true'))
      expect(found).not.toBeChecked()
      expect(screen.getByRole('status')).toHaveTextContent('Turning on…')
      await act(async () => answer.resolve(httpOk(noticesOn)))

      expect(await switchIs('on')).toBe(found)
      expect(found).toHaveFocus()
    }
  )

  it('offers the install page when turning them back on is refused', async () => {
    serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
    answerActivation(() => apiError(422, 'DISCORD_DM_REFUSED'))
    const { user } = renderSquadsFlow('/settings')

    await user.click(await switchIs('off'))
    await user.click(await button('Add it again'))

    await switchIs('off')
    expect(loadDocument).toHaveBeenCalledOnce()
    expect(activations()).toHaveLength(1)
  })

  it('turns notices off, and then turns them on directly', async () => {
    const answer = deferred<MockHttpResponse>()
    serveNoticesStatus(noticesOn)
    onHttp('DELETE', NOTICES, () => answer.promise)
    answerActivation(() => httpOk(noticesOn))
    const { user } = renderSquadsFlow('/settings')
    const found = await switchIs('on')

    await user.click(found)
    // Notices are on until the server says otherwise.
    await waitFor(() => expect(found).toHaveAttribute('aria-busy', 'true'))
    expect(found).toBeChecked()
    await act(async () => answer.resolve({ status: 204 }))
    await user.click(await switchIs('off'))

    await switchIs('on')
    expect(activations()).toEqual([{ locale: 'en' }])
  })

  it('stays on and offers another try when turning them off fails', async () => {
    serveNoticesStatus(noticesOn)
    onHttp('DELETE', NOTICES, () => apiError(500, 'INTERNAL_ERROR'))
    const { user } = renderSquadsFlow('/settings')

    await user.click(await switchIs('on'))
    expect(await screen.findByText('We could not turn off your notices.')).toBeInTheDocument()
    await switchIs('on')

    onHttp('DELETE', NOTICES, () => ({ status: 204 }))
    await user.click(await button('Try again'))
    expect(await switchIs('off')).toHaveFocus()
  })

  it.each([
    ['on', 'POST', { ...noticesOff, disabledReason: 'user' }],
    ['off', 'DELETE', noticesOn],
  ] as const)(
    'asks for a sign-in when the session ended before turning them %s',
    async (_, method, status) => {
      serveNoticesStatus(status)
      onHttp(method, NOTICES, () => apiError(401, 'UNAUTHORIZED'))
      const { user } = renderSquadsFlow('/settings')

      await user.click(await theSwitch())
      expect(await screen.findByText('Your session ended.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Try again/ })).not.toBeInTheDocument()
      await user.click(await button('Sign in again'))

      expect(authStore.signInSocialCalls).toEqual([
        { provider: 'discord', callbackURL: `${window.location.origin}/settings` },
      ])
      expect(countHttpCalls(method, NOTICES)).toBe(1)
    }
  )

  it('stays put and says so when the browser cannot keep the state', async () => {
    serveNoticesStatus(noticesOff)
    const { user } = renderSquadsFlow('/settings')
    const turnOn = await switchIs('off')
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })

    await user.click(turnOn)
    setItem.mockRestore()

    expect(loadDocument).not.toHaveBeenCalled()
    expect(toastStore.errorCalls).toHaveLength(1)
  })
})

describe('Settings, the return from Discord', () => {
  it.each([false, true])('activates once with the code (Strict Mode: %s)', async (strictMode) => {
    const answer = deferred<MockHttpResponse>()
    answerActivation(() => answer.promise)
    const { navigation } = await returnFromDiscord(noticesOff, 'code=abc', { strictMode })

    const busy = await theSwitch()
    await waitFor(() => expect(busy).toHaveAttribute('aria-busy', 'true'))
    expect(busy).toHaveAttribute('aria-disabled', 'true')
    expect(busy).not.toBeChecked()
    fireEvent.click(busy)
    // The query is gone before the answer, so a reload in the meantime has nothing to repeat.
    expect(window.location.pathname + window.location.search).toBe('/settings')
    expect(navigation.history.location.search).toBe('')

    await act(async () => answer.resolve(httpOk(noticesOn)))
    await switchIs('on')
    expect(activations()).toEqual([{ locale: 'en', code: 'abc' }])
  })

  it('does not let an older status read overwrite the activation', async () => {
    const lateStatus = deferred<MockHttpResponse>()
    serveNoticesStatus(noticesOff)
    const state = await leaveForDiscord()
    onHttp('GET', NOTICES, () => lateStatus.promise)
    answerActivation(() => httpOk(noticesOn))

    renderSquadsFlow(`/settings?code=abc&state=${state}`)
    await switchIs('on')
    await act(async () => lateStatus.resolve(httpOk(noticesOff)))

    await switchIs('on')
  })

  it('never activates again: not on a reload, nor from the same link', async () => {
    answerActivation(() => httpOk(noticesOn))
    const first = await returnFromDiscord(noticesOff, 'code=abc')
    const spentLink = getHttpLog().length
    await switchIs('on')
    first.unmount()
    expect(spentLink).toBeGreaterThan(0)

    renderSquadsFlow('/settings').unmount()
    renderSquadsFlow('/settings?code=abc&state=spent')
    await switchIs('off')
    await settleNavigation()

    expect(activations()).toHaveLength(1)
    expect(window.location.search).toBe('')
  })

  it('never activates a pasted link', async () => {
    serveNoticesStatus(noticesOff)
    renderSquadsFlow('/settings?code=stolen&state=theirs')

    await switchIs('off')
    expect(activations()).toEqual([])
    expect(window.location.search).toBe('')
  })

  it('says the bot was not added after a cancel, and calls nothing', async () => {
    const { user } = await returnFromDiscord(noticesOff, 'error=access_denied')

    expect(await screen.findByText(/You did not add the bot/)).toBeInTheDocument()
    expect(activations()).toEqual([])
    expect(window.location.search).toBe('')

    vi.mocked(loadDocument).mockClear()
    await user.click(await button('Add the bot'))
    expect(loadDocument).toHaveBeenCalledOnce()
  })

  it('says the bot was not added when the return has the right state but no code', async () => {
    await returnFromDiscord(noticesOff, '')

    expect(await screen.findByText(/You did not add the bot/)).toBeInTheDocument()
    await switchIs('off')
    expect(activations()).toEqual([])
    expect(window.location.search).toBe('')
  })

  it('cleans the URL for a visitor whose session ended meanwhile, and calls nothing', async () => {
    await returnFromDiscord(noticesOff, 'code=abc', { user: null })

    expect(screen.getByRole('heading', { name: 'Sign in to see your settings' })).toBeVisible()
    expect(window.location.search).toBe('')
    expect(activations()).toEqual([])
  })

  it('explains a refused message and offers Discord again', async () => {
    answerActivation(() => apiError(422, 'DISCORD_DM_REFUSED'))
    await returnFromDiscord(noticesOff, 'code=abc')

    expect(await screen.findByText(/Discord refused the bot's message/)).toBeInTheDocument()
    await switchIs('off')
    expect(await button('Add it again')).toBeEnabled()
  })

  it('asks for a new install when Discord does not take the code', async () => {
    answerActivation(() => apiError(422, 'INVALID_DISCORD_CODE'))
    await returnFromDiscord(noticesOff, 'code=abc')

    expect(await screen.findByText(/no longer valid/)).toBeInTheDocument()
    await switchIs('off')
    expect(await button('Add it again')).toBeEnabled()
  })

  it('tries again with the same code after an outage', async () => {
    answerActivation(() => apiError(503, 'DISCORD_UNAVAILABLE'))
    const { user } = await returnFromDiscord(noticesOff, 'code=abc')

    expect(await screen.findByText(/could not turn on your notices/)).toBeInTheDocument()
    answerActivation(() => httpOk(noticesOn))
    await user.click(await button('Try again'))

    await switchIs('on')
    expect(activations()).toEqual([
      { locale: 'en', code: 'abc' },
      { locale: 'en', code: 'abc' },
    ])
  })

  it('hides the section when the server stopped sending notices meanwhile', async () => {
    serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
    answerActivation(() => {
      serveNoticesStatus(noticesUnavailable)
      return apiError(503, 'DISCORD_NOTICES_UNAVAILABLE')
    })
    const { user } = renderSquadsFlow('/settings')
    await user.click(await switchIs('off'))

    await waitFor(() => expect(screen.queryByText('Discord notices')).not.toBeInTheDocument())
  })
})

describe('Settings, when the session changes in another tab', () => {
  const ANA = { id: 'user-ana', name: 'Ana', email: 'ana@squadzr.test', image: null }
  const BRUNO = { id: 'user-bruno', name: 'Bruno', email: 'bruno@squadzr.test', image: null }

  /** Opens the page in the shell as Ana, past the session check that follows the mount. */
  async function openAsAna(status: DiscordNoticesStatusDto) {
    vi.mocked(getSession).mockClear()
    serveNoticesStatus(status)
    const flow = renderSquadsFlow('/settings', { user: ANA, shell: true })
    await waitFor(() => expect(getSession).toHaveBeenCalled())
    await settleNavigation()
    return flow
  }

  /** The window regains focus, so the session provider asks who the viewer is now. */
  const focusWindow = () =>
    act(async () => {
      window.dispatchEvent(new Event('focus'))
    })

  async function becomeBruno() {
    signInAsFakeUser(BRUNO)
    await focusWindow()
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Account' })).toHaveTextContent('Bruno')
    )
  }

  const cachedStatuses = (queryClient: QueryClient) =>
    queryClient.getQueriesData({ queryKey: ['discord-notices'] }).flatMap(([, data]) => data ?? [])

  it("never shows one person's switch to the next, who gets their own", async () => {
    const { user } = await openAsAna(noticesOn)
    await switchIs('on')

    const brunosStatus = deferred<MockHttpResponse>()
    onHttp('GET', NOTICES, () => brunosStatus.promise)
    await becomeBruno()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()

    await act(async () => brunosStatus.resolve(httpOk(noticesOff)))
    await user.click(await switchIs('off'))
    expect(loadDocument).toHaveBeenCalledOnce()
    expect(countHttpCalls('DELETE', NOTICES)).toBe(0)
  })

  it('keeps no status once the person is signed out, nor for who signs in next', async () => {
    const { queryClient } = await openAsAna(noticesOn)
    await switchIs('on')

    signOutFakeUser()
    await focusWindow()
    expect(
      await screen.findByRole('heading', { name: 'Sign in to see your settings' })
    ).toBeVisible()
    await waitFor(() => expect(cachedStatuses(queryClient)).toEqual([]))

    serveNoticesStatus(noticesOff)
    await becomeBruno()
    await switchIs('off')
  })

  it("does not write a command still in flight into the next person's status", async () => {
    const answer = deferred<MockHttpResponse>()
    const { user } = await openAsAna({ ...noticesOff, disabledReason: 'user' })
    answerActivation(() => answer.promise)
    await user.click(await switchIs('off'))
    await waitFor(() => expect(activations()).toHaveLength(1))

    serveNoticesStatus(noticesOff)
    await becomeBruno()
    await switchIs('off')
    await act(async () => answer.resolve(httpOk(noticesOn)))
    await settleNavigation()

    await switchIs('off')
  })

  it("does not show one person's problem to the next", async () => {
    const { user } = await openAsAna({ ...noticesOff, disabledReason: 'user' })
    answerActivation(() => apiError(429, 'RATE_LIMITED', 90_000))
    await user.click(await switchIs('off'))
    expect(await screen.findByText(/Too many tries/)).toBeInTheDocument()

    await becomeBruno()
    await switchIs('off')
    expect(screen.queryByText(/Too many tries/)).not.toBeInTheDocument()
    expect(await theSwitch()).not.toHaveAttribute('aria-disabled')
  })
})

describe('Settings, what a screen reader is told', () => {
  it.each([
    ['refused', 422, 'DISCORD_DM_REFUSED', /Discord refused the bot's message/],
    ['failed', 503, 'DISCORD_UNAVAILABLE', /could not turn on your notices/],
    ['ended by an expired session', 401, 'UNAUTHORIZED', /Your session ended/],
  ])('announces an activation that was %s', async (_, status, code, text) => {
    serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
    answerActivation(() => apiError(status, code))
    const { user } = renderSquadsFlow('/settings')
    const found = await switchIs('off')
    const announcer = screen.getByRole('status')

    await user.click(found)

    // The same live region from the start: one that arrives with its text may not be announced.
    await waitFor(() => expect(announcer).toHaveTextContent(text))
    expect(announcer).toBeInTheDocument()
  })

  it('announces a wait once, while the countdown keeps running on screen', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
      answerActivation(() => apiError(429, 'RATE_LIMITED', 50_000))
      renderSquadsFlow('/settings')
      fireEvent.click(await switchIs('off'))
      const waiting = await button(/^Try again in \d+ s$/)
      const label = waiting.textContent
      const announcer = screen.getByRole('status')
      expect(announcer).toHaveTextContent(/Too many tries/)
      const changes = vi.fn()
      const observer = new MutationObserver(changes)
      observer.observe(announcer, { childList: true, subtree: true, characterData: true })

      await act(() => vi.advanceTimersByTimeAsync(5_000))
      observer.disconnect()

      expect(waiting).not.toHaveTextContent(label)
      expect(changes).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Settings, too many activations', () => {
  it('says the right wait from the first paint, counts it down and unlocks by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
      answerActivation(() => apiError(429, 'RATE_LIMITED', 90_000))
      const painted: string[] = []
      renderSquadsFlow('/settings')
      const turnOn = await switchIs('off')
      // The page stays open for a while before the first try.
      await act(() => vi.advanceTimersByTimeAsync(300_000))
      const observer = new MutationObserver(() => {
        const action = screen.queryByRole('button', { name: /^Try again/ })
        if (action) painted.push(action.textContent)
      })
      observer.observe(document.body, { childList: true, subtree: true, characterData: true })

      fireEvent.click(turnOn)
      const waiting = await button(/^Try again/)
      await act(() => vi.advanceTimersByTimeAsync(0))
      observer.disconnect()
      expect(new Set(painted)).toEqual(new Set(['Try again in 2 min']))
      expect(waiting).toHaveAttribute('aria-disabled', 'true')
      expect(turnOn).toHaveAttribute('aria-disabled', 'true')
      expect(turnOn).not.toBeChecked()
      fireEvent.click(waiting)
      fireEvent.click(turnOn)
      expect(screen.getByRole('status')).toHaveTextContent(/Too many tries/)

      await act(() => vi.advanceTimersByTimeAsync(60_000))
      expect(waiting).toHaveAccessibleName(/^Try again in \d+ s$/)

      await act(() => vi.advanceTimersByTimeAsync(31_000))
      expect(waiting).toHaveAccessibleName('Try again')
      expect(waiting).not.toHaveAttribute('aria-disabled')
      expect(turnOn).not.toHaveAttribute('aria-disabled')
    } finally {
      vi.useRealTimers()
    }
    expect(countHttpCalls('POST', NOTICES)).toBe(1)
  })
})

describe('Settings in the shell', () => {
  it('is one click from the account menu', async () => {
    onHttp('GET', '/api/rooms', () => httpOk(boardSquads))
    serveNoticesStatus(noticesOff)
    const { user, navigation } = renderSquadsFlow('/squads', { shell: true })

    await user.click(await button('Caio'))
    const link = await screen.findByRole('link', { name: 'Settings' })
    expect(link).toHaveAttribute('href', '/settings')
    await user.click(link)

    expect(navigation.calls).toEqual([{ method: 'push', href: '/settings' }])
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument()
  })
})
