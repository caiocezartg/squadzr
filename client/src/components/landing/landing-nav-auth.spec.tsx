/**
 * The landing nav's sign-in. From the English landing it returns to the board; from `/pt-br` it
 * returns to `/pt-br`. Either way the page's language becomes the visitor's choice before the
 * Discord round trip, so the app opens in the language the visitor was reading.
 */

import { afterEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { LOCALE_COOKIE } from '@/i18n/locales'
import ptBR from '@/locales/pt-BR.json'
import { authStore } from '@/test/stubs'
import { LandingNavAuth } from './landing-nav-auth'

function readLocaleCookie(): string | undefined {
  const entry = document.cookie.split('; ').find((cookie) => cookie.startsWith(`${LOCALE_COOKIE}=`))
  return entry?.slice(LOCALE_COOKIE.length + 1)
}

afterEach(() => {
  document.cookie = `${LOCALE_COOKIE}=; path=/; max-age=0`
})

describe('LandingNavAuth', () => {
  it('signs in from /pt-br back to /pt-br, with Portuguese kept for the app', async () => {
    document.cookie = `${LOCALE_COOKIE}=en; path=/`
    const user = userEvent.setup({ delay: null })
    render(
      <NextIntlClientProvider locale="pt-BR" messages={ptBR}>
        <LandingNavAuth />
      </NextIntlClientProvider>
    )

    await user.click(screen.getByRole('button', { name: ptBR.landing.nav.signIn }))

    expect(readLocaleCookie()).toBe('pt-BR')
    expect(authStore.signInSocialCalls).toEqual([
      { provider: 'discord', callbackURL: `${window.location.origin}/pt-br` },
    ])
  })

  it('signs in from the English landing back to the board, with English kept as the choice', async () => {
    const user = userEvent.setup({ delay: null })
    render(<LandingNavAuth />)

    await user.click(screen.getByRole('button', { name: 'Sign in with Discord' }))

    expect(readLocaleCookie()).toBe('en')
    expect(authStore.signInSocialCalls).toEqual([
      { provider: 'discord', callbackURL: `${window.location.origin}/squads` },
    ])
  })

  it('signs in back to the page that asks for it, whatever the language', async () => {
    const user = userEvent.setup({ delay: null })
    render(<LandingNavAuth returnPath="/games/valorant" />)

    await user.click(screen.getByRole('button', { name: 'Sign in with Discord' }))

    expect(authStore.signInSocialCalls).toEqual([
      { provider: 'discord', callbackURL: `${window.location.origin}/games/valorant` },
    ])
  })
})
