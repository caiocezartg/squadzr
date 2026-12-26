import 'server-only'
import type { QueryClient } from '@tanstack/react-query'
import { ACTIVITY_METRICS, type OverviewPeriod } from '@squadzr/schemas'
import { loadAdminActivity, loadAdminOverview } from '@/lib/server/admin-overview'
import { prefetchLogged } from '@/lib/server/prefetch-logged'
import type { RequestViewer } from '@/lib/server/viewer'
import { activityQueryKey, overviewQueryKey } from './overview-query'

/**
 * Reads the Overview of one period and every metric's Activity series in the request's query client,
 * and settles when the reads have, so the tiles and the chart are in the HTML the server sends. The
 * server bounds each read at two seconds. It never rejects: a failed read is logged and left out of the
 * state the page hands to the browser, which reads it again.
 */
export async function prefetchAdminOverviewAndWait(
  queryClient: QueryClient,
  viewer: RequestViewer,
  period: OverviewPeriod
): Promise<void> {
  await Promise.all([
    prefetchLogged(queryClient, overviewQueryKey(period), 'Overview', () =>
      loadAdminOverview(viewer, period)
    ),
    ...ACTIVITY_METRICS.map((metric) =>
      prefetchLogged(queryClient, activityQueryKey(metric, period), 'Activity', () =>
        loadAdminActivity(viewer, metric, period)
      )
    ),
  ])
}
