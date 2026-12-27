/**
 * The Settings page (issue #261): the account, the Discord Notices section in each state, and the return
 * from Discord. The page renders in the app shell's providers; HTTP answers from the route table.
 */

import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DiscordNoticesStatusDto } from '@squadzr/schemas'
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
import { authStore, toastStore } from './stubs'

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

/** Presses the button that leaves for Discord and returns the state the page sent along. */
async function leaveForDiscord(label: string): Promise<string> {
  const flow = renderSquadsFlow('/settings')
  await flow.user.click(await button(label))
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
  const state = await leaveForDiscord('Turn on notices')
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
    expect(account).toHaveTextContent(/come from Discord/)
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

    await button('Turn on notices')
    expect(screen.queryByText(/delete/i)).not.toBeInTheDocument()
  })
})

describe('Settings, Discord notices', () => {
  it('says what arrives and how to remove the bot, on or off', async () => {
    for (const status of [noticesOff, noticesOn]) {
      serveNoticesStatus(status)
      const { unmount } = renderSquadsFlow('/settings')

      const section = await screen.findByRole('region', { name: 'Discord notices' })
      expect(section).toHaveTextContent('When your squad fills up')
      expect(section).toHaveTextContent('When you become the host')
      expect(section).toHaveTextContent('When your squad is closed')
      expect(section).toHaveTextContent('Authorized Apps')
      unmount()
    }
  })

  it('holds its place while a cold cache reads the status, and shows no switch yet', async () => {
    const status = deferred<MockHttpResponse>()
    onHttp('GET', NOTICES, () => status.promise)
    renderSquadsFlow('/settings')

    expect(screen.getByTestId('discord-notices-skeleton')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()

    await act(async () => status.resolve(httpOk(noticesOn)))
    expect(await button('Turn off notices')).toBeEnabled()
    expect(screen.queryByTestId('discord-notices-skeleton')).not.toBeInTheDocument()
  })

  it('shows a cached status at once on a second visit, while it is read again', async () => {
    serveNoticesStatus(noticesOn)
    const first = renderSquadsFlow('/settings')
    await button('Turn off notices')
    first.unmount()
    await first.queryClient.invalidateQueries()
    onHttp('GET', NOTICES, () => new Promise(() => undefined))

    renderSquadsFlow('/settings', { queryClient: first.queryClient })

    expect(screen.getByRole('button', { name: 'Turn off notices' })).toBeInTheDocument()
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

    expect(await button('Turn on notices')).toBeEnabled()
  })

  it('sends a person who never had notices to Discord, without activating', async () => {
    serveNoticesStatus(noticesOff)
    const state = await leaveForDiscord('Turn on notices')

    expect(state).not.toBe('')
    expect(vi.mocked(loadDocument).mock.lastCall?.[0]).toBe(`${INSTALL_URL}&state=${state}`)
    expect(activations()).toEqual([])
  })

  it('explains a refusal and sends the person back to Discord, without activating', async () => {
    serveNoticesStatus({ ...noticesOff, disabledReason: 'refused' })
    const { user } = renderSquadsFlow('/settings')

    expect(await screen.findByText(/Discord refused the bot's message/)).toBeInTheDocument()
    await user.click(await button('Add the bot'))

    expect(loadDocument).toHaveBeenCalledOnce()
    expect(activations()).toEqual([])
  })

  it('turns notices the person turned off back on directly, with no code', async () => {
    serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
    answerActivation(() => httpOk(noticesOn))
    const { user } = renderSquadsFlow('/settings')

    await user.click(await button('Turn on notices'))

    expect(await button('Turn off notices')).toBeEnabled()
    expect(screen.getByRole('status')).toHaveTextContent('Notices are on')
    expect(activations()).toEqual([{ locale: 'en' }])
    expect(loadDocument).not.toHaveBeenCalled()
  })

  it('keeps keyboard focus on the button from off to on', async () => {
    const answer = deferred<MockHttpResponse>()
    serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
    answerActivation(() => answer.promise)
    const { user } = renderSquadsFlow('/settings')
    const turnOn = await button('Turn on notices')

    turnOn.focus()
    await user.keyboard('{Enter}')
    expect(await button('Turning on…')).toHaveFocus()
    await act(async () => answer.resolve(httpOk(noticesOn)))

    expect(await button('Turn off notices')).toHaveFocus()
  })

  it('offers the install page when turning them back on is refused', async () => {
    serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
    answerActivation(() => apiError(422, 'DISCORD_DM_REFUSED'))
    const { user } = renderSquadsFlow('/settings')

    await user.click(await button('Turn on notices'))
    await user.click(await button('Add the bot'))

    expect(loadDocument).toHaveBeenCalledOnce()
    expect(activations()).toHaveLength(1)
  })

  it('turns notices off, and then offers to turn them on directly', async () => {
    serveNoticesStatus(noticesOn)
    onHttp('DELETE', NOTICES, () => ({ status: 204 }))
    answerActivation(() => httpOk(noticesOn))
    const { user } = renderSquadsFlow('/settings')

    await user.click(await button('Turn off notices'))
    await user.click(await button('Turn on notices'))

    expect(await button('Turn off notices')).toBeEnabled()
    expect(activations()).toEqual([{ locale: 'en' }])
  })

  it('keeps notices on and says so when turning them off fails', async () => {
    serveNoticesStatus(noticesOn)
    onHttp('DELETE', NOTICES, () => apiError(500, 'INTERNAL_ERROR'))
    const { user } = renderSquadsFlow('/settings')

    await user.click(await button('Turn off notices'))

    await waitFor(() => expect(toastStore.errorCalls).toHaveLength(1))
    expect(await button('Turn off notices')).toBeEnabled()
  })

  it('stays put and says so when the browser cannot keep the state', async () => {
    serveNoticesStatus(noticesOff)
    const { user } = renderSquadsFlow('/settings')
    const turnOn = await button('Turn on notices')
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

    const busy = await button('Turning on…')
    expect(busy).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(busy)
    // The query is gone before the answer, so a reload in the meantime has nothing to repeat.
    expect(window.location.pathname + window.location.search).toBe('/settings')
    expect(navigation.history.location.search).toBe('')

    await act(async () => answer.resolve(httpOk(noticesOn)))
    expect(await button('Turn off notices')).toBeEnabled()
    expect(activations()).toEqual([{ locale: 'en', code: 'abc' }])
  })

  it('does not let an older status read overwrite the activation', async () => {
    const lateStatus = deferred<MockHttpResponse>()
    serveNoticesStatus(noticesOff)
    const state = await leaveForDiscord('Turn on notices')
    onHttp('GET', NOTICES, () => lateStatus.promise)
    answerActivation(() => httpOk(noticesOn))

    renderSquadsFlow(`/settings?code=abc&state=${state}`)
    await button('Turn off notices')
    await act(async () => lateStatus.resolve(httpOk(noticesOff)))

    expect(await button('Turn off notices')).toBeEnabled()
  })

  it('never activates again: not on a reload, nor from the same link', async () => {
    answerActivation(() => httpOk(noticesOn))
    const first = await returnFromDiscord(noticesOff, 'code=abc')
    const spentLink = getHttpLog().length
    await button('Turn off notices')
    first.unmount()
    expect(spentLink).toBeGreaterThan(0)

    renderSquadsFlow('/settings').unmount()
    renderSquadsFlow('/settings?code=abc&state=spent')
    await button('Turn on notices')
    await settleNavigation()

    expect(activations()).toHaveLength(1)
    expect(window.location.search).toBe('')
  })

  it('never activates a pasted link', async () => {
    serveNoticesStatus(noticesOff)
    renderSquadsFlow('/settings?code=stolen&state=theirs')

    await button('Turn on notices')
    expect(activations()).toEqual([])
    expect(window.location.search).toBe('')
  })

  it('says the bot was not added after a cancel, and calls nothing', async () => {
    const { user } = await returnFromDiscord(noticesOff, 'error=access_denied')

    expect(await screen.findByText(/You did not add the bot/)).toBeInTheDocument()
    expect(activations()).toEqual([])
    expect(window.location.search).toBe('')

    vi.mocked(loadDocument).mockClear()
    await user.click(await button('Turn on notices'))
    expect(loadDocument).toHaveBeenCalledOnce()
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
    expect(await button('Add the bot')).toBeEnabled()
  })

  it('asks for a new install when Discord does not take the code', async () => {
    answerActivation(() => apiError(422, 'INVALID_DISCORD_CODE'))
    await returnFromDiscord(noticesOff, 'code=abc')

    expect(await screen.findByText(/no longer valid/)).toBeInTheDocument()
    expect(await button('Add the bot')).toBeEnabled()
  })

  it('tries again with the same code after an outage', async () => {
    answerActivation(() => apiError(503, 'DISCORD_UNAVAILABLE'))
    const { user } = await returnFromDiscord(noticesOff, 'code=abc')

    expect(await screen.findByText(/could not turn on your notices/)).toBeInTheDocument()
    answerActivation(() => httpOk(noticesOn))
    await user.click(await button('Try again'))

    expect(await button('Turn off notices')).toBeEnabled()
    expect(activations()).toEqual([
      { locale: 'en', code: 'abc' },
      { locale: 'en', code: 'abc' },
    ])
  })

  it('hides the section when the server stopped sending notices meanwhile', async () => {
    const flow = await returnFromDiscord(noticesOff, 'x=1')
    await button('Turn on notices')
    flow.unmount()

    serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
    answerActivation(() => {
      serveNoticesStatus(noticesUnavailable)
      return apiError(503, 'DISCORD_NOTICES_UNAVAILABLE')
    })
    const { user } = renderSquadsFlow('/settings')
    await user.click(await button('Turn on notices'))

    await waitFor(() => expect(screen.queryByText('Discord notices')).not.toBeInTheDocument())
  })
})

describe('Settings, too many activations', () => {
  it('counts the wait down on the button and unlocks by itself', async () => {
    serveNoticesStatus({ ...noticesOff, disabledReason: 'user' })
    answerActivation(() => apiError(429, 'RATE_LIMITED', 90_000))
    renderSquadsFlow('/settings')
    const turnOn = await button('Turn on notices')

    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      fireEvent.click(turnOn)
      const waiting = await button('Try again in 2 min')
      expect(waiting).toHaveAttribute('aria-disabled', 'true')
      fireEvent.click(waiting)
      expect(screen.getByRole('status')).toHaveTextContent(/Too many tries/)

      await act(() => vi.advanceTimersByTimeAsync(60_000))
      expect(waiting).toHaveAccessibleName(/^Try again in \d+ s$/)

      await act(() => vi.advanceTimersByTimeAsync(31_000))
      expect(waiting).toHaveAccessibleName('Try again')
      expect(waiting).not.toHaveAttribute('aria-disabled')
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
