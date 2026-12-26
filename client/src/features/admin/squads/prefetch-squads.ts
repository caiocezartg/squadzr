import 'server-only'
import type { QueryClient } from '@tanstack/react-query'
import { loadAdminSquads } from '@/lib/server/admin-squads'
import { prefetchLogged } from '@/lib/server/prefetch-logged'
import type { RequestViewer } from '@/lib/server/viewer'
import { adminSquadsQueryKey, type AdminSquadsParams } from './squads-query'

/**
 * Reads one page of the Open Squads in the request's query client and settles when the read has, so the
 * table is in the HTML the server sends. The server bounds the read at two seconds. It never rejects:
 * a failed read is logged and left out of the state the page hands to the browser, which reads it again.
 */
export function prefetchAdminSquadsAndWait(
  queryClient: QueryClient,
  viewer: RequestViewer,
  params: AdminSquadsParams
): Promise<void> {
  return prefetchLogged(queryClient, adminSquadsQueryKey(params), 'Squads', () =>
    loadAdminSquads(viewer, params)
  )
}
