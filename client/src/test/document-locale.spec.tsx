/**
 * The document follows the page's language (#209). The root layout, which holds `<html lang>` and the
 * messages, renders once per document, and a client navigation renders only the segments that change.
 * Each group layout passes the language the server rendered it in: a Public Page's from its URL, the
 * app's and the admin panel's from the visitor's choice. When it differs from the document's, as when
 * `/pt-br` opened by a visitor who prefers English leads to the board, the route is refreshed so the
 * root layout renders again in it; a page in the document's language does nothing.
 */

import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement, ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AppLayout from '@/app/(app)/layout'
import LandingLayout from '@/app/(landing)/layout'
import LegalLayout from '@/app/(legal)/layout'
import AdminLayout from '@/app/admin/layout'
import type { Locale } from '@/i18n/locales'
import { createTestQueryClient } from './harness'
import { createHarnessNavigation } from './navigation'

// The language the server rendered the request in, which `getLocale` reads.
const request = vi.hoisted(() => ({ locale: 'en' as Locale }))
vi.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve(request.locale) }))

// The shells, the server reads and the admin gate have their own specs; here only the language counts.
const { passThrough } = vi.hoisted(() => ({
  passThrough: ({ children }: { readonly children: ReactNode }) => children,
}))
vi.mock('@/components/layout/app-shell', () => ({ AppShell: passThrough }))
vi.mock('@/features/admin', () => ({ AdminShell: passThrough }))
vi.mock('@/features/squad-board/server', () => ({
  prefetchSquadBoardAndWait: async () => undefined,
}))
vi.mock('@/features/my-squads/server', () => ({ prefetchMySquadsAndWait: async () => undefined }))
vi.mock('@/lib/server/viewer', () => ({ getRequestViewer: async () => ({ cookie: null }) }))
vi.mock('@/lib/server/admin-gate', () => ({ requireAdminSession: async () => ({}) }))

type GroupLayout = (props: { readonly children: ReactNode }) => Promise<ReactElement>

const LAYOUTS: { name: string; url: string; layout: GroupLayout }[] = [
  { name: 'landing', url: '/pt-br', layout: LandingLayout },
  { name: 'legal pages', url: '/pt-br/terms', layout: LegalLayout },
  { name: 'app', url: '/squads', layout: AppLayout },
  { name: 'admin panel', url: '/admin', layout: AdminLayout },
]

/** The layout the server rendered in `locale`, in the suite's English document. */
async function renderLayout(layout: GroupLayout, locale: Locale): Promise<void> {
  request.locale = locale
  const element = await layout({ children: <p>page</p> })
  render(<QueryClientProvider client={createTestQueryClient()}>{element}</QueryClientProvider>)
}

describe.each(LAYOUTS)('the $name layout', ({ url, layout }) => {
  it('refreshes the route when the server rendered it in another language than the document', async () => {
    const navigation = createHarnessNavigation(url)

    await renderLayout(layout, 'pt-BR')

    expect(screen.getByText('page')).toBeInTheDocument()
    expect(navigation.calls).toEqual([{ method: 'refresh' }])
  })

  it("leaves a page in the document's language as it is", async () => {
    const navigation = createHarnessNavigation(url)

    await renderLayout(layout, 'en')

    expect(screen.getByText('page')).toBeInTheDocument()
    expect(navigation.calls).toEqual([])
  })
})
