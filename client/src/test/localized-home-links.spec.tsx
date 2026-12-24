/**
 * The ways back to the landing keep the current language (#209): the logos of the app shell and of the
 * admin shell, the not-found page and sign-out lead to `/pt-br` in Portuguese, straight to the page
 * rather than through the root's redirect, so the document never shows a page in another language.
 * In English they lead to `/` (app-shell.spec.tsx, use-sign-out.spec.tsx, not-found.spec.tsx).
 */

import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it } from 'vitest'
import { AppShell } from '@/components/layout/app-shell'
import { NotFound } from '@/components/ui/not-found'
import { AdminShell } from '@/features/admin'
import ptBR from '@/locales/pt-BR.json'
import { createTestQueryClient } from './harness'
import { httpOk, onHttp } from './http-router'
import { createHarnessNavigation } from './navigation'
import { signInAsFakeUser } from './stubs'

/** `element` rendered in Portuguese, as the root layout provides it to a `pt-BR` request. */
function renderInPortuguese(url: string, element: ReactNode) {
  const navigation = createHarnessNavigation(url)
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <NextIntlClientProvider locale="pt-BR" messages={ptBR}>
        {element}
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
  return { navigation, user: userEvent.setup({ delay: null }) }
}

beforeEach(() => {
  onHttp('GET', '/api/rooms', () => httpOk({ rooms: [] }))
  onHttp('GET', '/api/rooms/my', () => httpOk({ hosted: [], joined: [] }))
  onHttp('GET', '/api/notifications', () => httpOk({ notifications: [] }))
})

describe('in Portuguese', () => {
  it('the app shell logos lead to /pt-br', async () => {
    const { navigation, user } = renderInPortuguese('/squads', <AppShell>page</AppShell>)
    const sidebar = within(screen.getByRole('complementary', { name: ptBR.ds.shell.menu }))
    const topBar = within(screen.getByRole('banner'))

    expect(topBar.getByRole('link', { name: ptBR.ds.shell.home })).toHaveAttribute('href', '/pt-br')
    await user.click(sidebar.getByRole('link', { name: ptBR.ds.shell.home }))

    expect(navigation.calls).toEqual([{ method: 'push', href: '/pt-br' }])
  })

  it('the admin shell logos lead to /pt-br', () => {
    renderInPortuguese('/admin', <AdminShell>page</AdminShell>)

    const logos = screen.getAllByRole('link', { name: ptBR.admin.home })
    // The fixed sidebar and the top bar each carry one.
    expect(logos).toHaveLength(2)
    for (const logo of logos) expect(logo).toHaveAttribute('href', '/pt-br')
  })

  it('the not-found page leads home to /pt-br', () => {
    renderInPortuguese('/pt-br/nope', <NotFound />)

    expect(screen.getByRole('link', { name: ptBR.ds.shell.home })).toHaveAttribute('href', '/pt-br')
    expect(screen.getByRole('link', { name: ptBR.notFound.backToHome })).toHaveAttribute(
      'href',
      '/pt-br'
    )
  })

  it('sign-out lands on /pt-br, then refreshes', async () => {
    signInAsFakeUser({ name: 'Caio' })
    const { navigation, user } = renderInPortuguese('/squads', <AppShell>page</AppShell>)
    const sidebar = within(screen.getByRole('complementary', { name: ptBR.ds.shell.menu }))

    await user.click(sidebar.getByRole('button', { name: /caio/i }))
    await user.click(await screen.findByRole('button', { name: ptBR.common.signOut }))

    await waitFor(() =>
      expect(navigation.calls.slice(-2)).toEqual([
        { method: 'push', href: '/pt-br' },
        { method: 'refresh' },
      ])
    )
  })
})
