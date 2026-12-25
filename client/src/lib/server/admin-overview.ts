import 'server-only'
import {
  activityResponseSchema,
  overviewResponseSchema,
  type ActivityMetric,
  type ActivityResponse,
  type OverviewPeriod,
  type OverviewResponse,
} from '@squadzr/schemas'
import type { RequestViewer } from './viewer'
import { readAsViewer } from './viewer-read'

/**
 * The Overview as the viewer may read it (a moderator gets no recent audit). The response is that
 * viewer's data, so it is read per request and never cached. Any failure throws.
 */
export function loadAdminOverview(
  viewer: RequestViewer,
  period: OverviewPeriod
): Promise<OverviewResponse> {
  return readAsViewer(viewer, `/api/admin/overview?period=${period}`, overviewResponseSchema)
}

/** One metric's per-day series of the Activity chart. Any failure throws. */
export function loadAdminActivity(
  viewer: RequestViewer,
  metric: ActivityMetric,
  period: OverviewPeriod
): Promise<ActivityResponse> {
  return readAsViewer(
    viewer,
    `/api/admin/activity?metric=${metric}&period=${period}`,
    activityResponseSchema
  )
}
