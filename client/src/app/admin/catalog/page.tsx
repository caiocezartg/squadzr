import type { Metadata } from 'next'
import { HydrationBoundary } from '@tanstack/react-query'
import { AdminGamesPage, adminGamesParamsFrom } from '@/features/admin/page'
import { prefetchAdminGamesAndWait } from '@/features/admin/server'
import { prefetchRoute } from '@/lib/query-client'
import { requireFullAdminSession } from '@/lib/server/admin-gate'
import { adminMetadata } from '@/lib/server/admin-metadata'
import { getRequestViewer } from '@/lib/server/viewer'

export function generateMetadata(): Promise<Metadata> {
  return adminMetadata({ title: 'Catalog' }, 'full')
}

interface AdminCatalogGamesRouteProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}

/**
 * The Catalog page's Games tab. A moderator passes the layout's gate and is stopped here with
 * not-found, before the reads are sent. They are waited for, so a hard load has the data in its
 * HTML; a read that fails or takes over two seconds is left to the browser.
 */
export default async function AdminCatalogGamesRoute({
  searchParams,
}: AdminCatalogGamesRouteProps) {
  await requireFullAdminSession()
  const params = adminGamesParamsFrom(await searchParams)
  const viewer = await getRequestViewer()
  const state = await prefetchRoute((queryClient) =>
    prefetchAdminGamesAndWait(queryClient, viewer, params)
  )

  return (
    <HydrationBoundary state={state}>
      <AdminGamesPage />
    </HydrationBoundary>
  )
}
