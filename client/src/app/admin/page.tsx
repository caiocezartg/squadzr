import { HydrationBoundary } from '@tanstack/react-query'
import { AdminOverviewPage, overviewPeriodFrom } from '@/features/admin/page'
import { prefetchAdminOverviewAndWait } from '@/features/admin/server'
import { prefetchRoute } from '@/lib/query-client'
import { requireAdminSession } from '@/lib/server/admin-gate'
import { getRequestViewer } from '@/lib/server/viewer'

interface AdminOverviewRouteProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}

/**
 * The panel's overview, titled by the layout's default. It is waited for, so a hard load has the
 * numbers and the chart in its HTML; a read that fails or takes over two seconds is left to the
 * browser. The page renders beside the layout, not after it, so it passes the gate itself before
 * reading.
 */
export default async function AdminOverviewRoute({ searchParams }: AdminOverviewRouteProps) {
  await requireAdminSession()
  const period = overviewPeriodFrom((await searchParams).period)
  const viewer = await getRequestViewer()
  const state = await prefetchRoute((queryClient) =>
    prefetchAdminOverviewAndWait(queryClient, viewer, period)
  )

  return (
    <HydrationBoundary state={state}>
      <AdminOverviewPage />
    </HydrationBoundary>
  )
}
