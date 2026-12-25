import type { Metadata } from 'next'
import { HydrationBoundary } from '@tanstack/react-query'
import { AdminCatalogPage, catalogPageFrom } from '@/features/admin/page'
import { prefetchCatalogImportRunsAndWait } from '@/features/admin/server'
import { prefetchRoute } from '@/lib/query-client'
import { requireFullAdminSession } from '@/lib/server/admin-gate'
import { adminMetadata } from '@/lib/server/admin-metadata'
import { getRequestViewer } from '@/lib/server/viewer'

export function generateMetadata(): Promise<Metadata> {
  return adminMetadata({ title: 'Catalog' }, 'full')
}

interface AdminCatalogRouteProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}

/**
 * The Catalog page's Import runs tab. A moderator passes the layout's gate and is stopped here with
 * not-found, before the read is sent. The run history is waited for, so a hard load has the table
 * in its HTML; a read that fails or takes over two seconds is left to the browser.
 */
export default async function AdminCatalogRoute({ searchParams }: AdminCatalogRouteProps) {
  await requireFullAdminSession()
  const page = catalogPageFrom((await searchParams).page)
  const viewer = await getRequestViewer()
  const state = await prefetchRoute((queryClient) =>
    prefetchCatalogImportRunsAndWait(queryClient, viewer, page)
  )

  return (
    <HydrationBoundary state={state}>
      <AdminCatalogPage />
    </HydrationBoundary>
  )
}
