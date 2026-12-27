import type { ReactNode } from 'react'
import { HydrationBoundary } from '@tanstack/react-query'
import { getLocale } from 'next-intl/server'
import { AppShell } from '@/components/layout/app-shell'
import { LocaleSync } from '@/components/layout/locale-sync'
import { prefetchNoticesStatus } from '@/features/discord-notices/server'
import { prefetchMySquadsAndWait } from '@/features/my-squads/server'
import { prefetchSquadBoardAndWait } from '@/features/squad-board/server'
import { prefetchRoute } from '@/lib/query-client'
import { hasSessionCookie } from '@/lib/server/session-cookie'
import { getRequestViewer } from '@/lib/server/viewer'

/**
 * The shell of the app pages (Squad Board, Games, Lobby). It starts the sidebar's reads on the server and
 * waits for them, two seconds each at most, so the counts are in the HTML; a failed read is left to
 * the browser. The viewer's squads are read only with a session cookie, since the read would answer
 * 401 without one, and so is the status of their Discord Notices, which may take a moment longer than the
 * sidebar's reads. The layout stays mounted between pages, so it renders once per full load. A document
 * that arrives from a Public Page in another language renders again in the visitor's (see LocaleSync).
 */
export default async function AppLayout({ children }: { readonly children: ReactNode }) {
  const viewer = await getRequestViewer()
  const signedIn = hasSessionCookie(viewer.cookie)
  const state = await prefetchRoute((queryClient) => {
    const sidebarReads = Promise.all([
      prefetchSquadBoardAndWait(queryClient, viewer),
      signedIn ? prefetchMySquadsAndWait(queryClient, viewer) : undefined,
    ])
    return signedIn
      ? Promise.all([sidebarReads, prefetchNoticesStatus(queryClient, viewer, sidebarReads)])
      : sidebarReads
  })

  return (
    <HydrationBoundary state={state}>
      <LocaleSync locale={await getLocale()} />
      <AppShell>{children}</AppShell>
    </HydrationBoundary>
  )
}
