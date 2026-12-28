/**
 * The language toggle writes the locale cookie that the server reads. In the app it then refreshes the
 * route so the server renders the page in the chosen language; on a public page it opens the page's
 * twin URL in that language.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { LOCALE_COOKIE } from '@/i18n/locales'
import { loadDocument } from '@/lib/load-document'
import ptBR from '@/locales/pt-BR.json'
import { getHttpLog, httpError, onHttp } from '@/test/http-router'
import { createHarnessNavigation } from '@/test/navigation'
import { signInAsFakeUser } from '@/test/stubs'
import { LanguageToggle } from './language-toggle'
import { readLocaleCookie } from '@/test/locale-cookie'

vi.mock('@/lib/load-document', () => ({ loadDocument: vi.fn() }))

afterEach(() => {
  document.cookie = `${LOCALE_COOKIE}=; path=/; max-age=0`
  vi.mocked(loadDocument).mockClear()
})

describe('LanguageToggle on a public page', () => {
  it('writes the cookie and opens the Portuguese twin of the landing', async () => {
    const navigation = createHarnessNavigation('/')
    const user = userEvent.setup({ delay: null })
    render(<LanguageToggle />)

    await user.click(screen.getByRole('button', { name: 'PT' }))

    expect(readLocaleCookie()).toBe('pt-BR')
    expect(loadDocument).toHaveBeenCalledWith('/pt-br')
    expect(navigation.calls).toEqual([])
  })

  it('opens the English twin of a /pt-br page, keeping its query and hash', async () => {
    const navigation = createHarnessNavigation('/pt-br/privacy?x=1#data')
    const user = userEvent.setup({ delay: null })
    render(
      <NextIntlClientProvider locale="pt-BR" messages={ptBR}>
        <LanguageToggle />
      </NextIntlClientProvider>
    )

    await user.click(screen.getByRole('button', { name: 'EN' }))

    expect(readLocaleCookie()).toBe('en')
    expect(loadDocument).toHaveBeenCalledWith('/privacy?x=1#data')
    expect(navigation.calls).toEqual([])
  })

  it('opens the twin of a Game Page in either direction', async () => {
    createHarnessNavigation('/games/minecraft--1')
    const user = userEvent.setup({ delay: null })
    const { unmount } = render(<LanguageToggle />)

    await user.click(screen.getByRole('button', { name: 'PT' }))
    expect(readLocaleCookie()).toBe('pt-BR')
    expect(loadDocument).toHaveBeenLastCalledWith('/pt-br/games/minecraft--1')
    unmount()

    createHarnessNavigation('/pt-br/games/minecraft--1')
    render(
      <NextIntlClientProvider locale="pt-BR" messages={ptBR}>
        <LanguageToggle />
      </NextIntlClientProvider>
    )
    await user.click(screen.getByRole('button', { name: 'EN' }))
    expect(readLocaleCookie()).toBe('en')
    expect(loadDocument).toHaveBeenLastCalledWith('/games/minecraft--1')
  })

  it('opens /pt-br/terms from /terms', async () => {
    createHarnessNavigation('/terms')
    const user = userEvent.setup({ delay: null })
    render(<LanguageToggle />)

    await user.click(screen.getByRole('button', { name: 'PT' }))

    expect(loadDocument).toHaveBeenCalledWith('/pt-br/terms')
  })

  it('opens /pt-br/about from /about and /about from /pt-br/about', async () => {
    createHarnessNavigation('/about')
    const user = userEvent.setup({ delay: null })
    const { unmount } = render(<LanguageToggle />)

    await user.click(screen.getByRole('button', { name: 'PT' }))
    expect(loadDocument).toHaveBeenLastCalledWith('/pt-br/about')
    unmount()

    createHarnessNavigation('/pt-br/about')
    render(
      <NextIntlClientProvider locale="pt-BR" messages={ptBR}>
        <LanguageToggle />
      </NextIntlClientProvider>
    )

    await user.click(screen.getByRole('button', { name: 'EN' }))
    expect(loadDocument).toHaveBeenLastCalledWith('/about')
  })
})

describe('LanguageToggle', () => {
  it('writes the chosen locale to the cookie and refreshes the route', async () => {
    const navigation = createHarnessNavigation('/squads')
    const user = userEvent.setup({ delay: null })
    render(<LanguageToggle />)

    await user.click(screen.getByRole('button', { name: 'PT' }))

    expect(readLocaleCookie()).toBe('pt-BR')
    expect(navigation.calls).toEqual([{ method: 'refresh' }])
    expect(loadDocument).not.toHaveBeenCalled()
  })

  it('does nothing when the current language is chosen again', async () => {
    const navigation = createHarnessNavigation('/squads')
    const user = userEvent.setup({ delay: null })
    render(<LanguageToggle />)

    await user.click(screen.getByRole('button', { name: 'EN' }))

    expect(readLocaleCookie()).toBeUndefined()
    expect(navigation.calls).toEqual([])
  })

  it('presses the current language, in the order of the sidebar artboard', () => {
    render(<LanguageToggle />)

    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['PT', 'EN'])
    expect(screen.getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'PT' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('fills the sidebar column, PT and EN sharing the width', () => {
    render(<LanguageToggle />)

    expect(screen.getByRole('group', { name: 'Language' })).toHaveClass('flex', 'w-full')
    expect(screen.getByRole('button', { name: 'PT' })).toHaveClass('flex-1')
    expect(screen.getByRole('button', { name: 'EN' })).toHaveClass('flex-1')
  })
})

describe('LanguageToggle and the language of Discord Notices', () => {
  const localeWrites = () =>
    getHttpLog()
      .filter(({ path }) => path === '/api/discord-notices/locale')
      .map(({ method, body }) => ({ method, body }))

  it.each(['/squads', '/terms'])('saves the choice of a signed-in viewer on %s', async (url) => {
    onHttp('PUT', '/api/discord-notices/locale', () => ({ status: 204 }))
    signInAsFakeUser()
    createHarnessNavigation(url)
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const user = userEvent.setup({ delay: null })
    render(<LanguageToggle />)

    await user.click(screen.getByRole('button', { name: 'PT' }))

    expect(localeWrites()).toEqual([{ method: 'PUT', body: { locale: 'pt-BR' } }])
    // A public page opens a new document, which would drop a request without `keepalive`.
    expect(fetchSpy.mock.lastCall?.[1]).toMatchObject({ keepalive: true })
    fetchSpy.mockRestore()
  })

  it('switches the language even when the choice cannot be saved', async () => {
    onHttp('PUT', '/api/discord-notices/locale', () =>
      httpError(500, { error: 'INTERNAL_ERROR', message: 'failed' })
    )
    signInAsFakeUser()
    const navigation = createHarnessNavigation('/squads')
    const user = userEvent.setup({ delay: null })
    render(<LanguageToggle />)

    await user.click(screen.getByRole('button', { name: 'PT' }))

    expect(readLocaleCookie()).toBe('pt-BR')
    expect(navigation.calls).toEqual([{ method: 'refresh' }])
  })

  it('saves nothing for a visitor, nor when the current language is chosen again', async () => {
    createHarnessNavigation('/squads')
    const user = userEvent.setup({ delay: null })
    const { unmount } = render(<LanguageToggle />)
    await user.click(screen.getByRole('button', { name: 'PT' }))
    unmount()

    signInAsFakeUser()
    render(<LanguageToggle />)
    await user.click(screen.getByRole('button', { name: 'EN' }))

    expect(localeWrites()).toEqual([])
  })
})
