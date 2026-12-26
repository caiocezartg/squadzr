import 'server-only'
import { adminSquadsResponseSchema, type AdminSquadsResponse } from '@squadzr/schemas'
import { adminSquadsPath, type AdminSquadsParams } from '@/lib/admin-squads-path'
import type { RequestViewer } from './viewer'
import { readAsViewer } from './viewer-read'

/**
 * One page of the Open Squads as the panel viewer who sent the request may read it. The response is that
 * viewer's data, so it is read per request and never cached. Any failure throws.
 */
export function loadAdminSquads(
  viewer: RequestViewer,
  params: AdminSquadsParams
): Promise<AdminSquadsResponse> {
  return readAsViewer(viewer, adminSquadsPath(params), adminSquadsResponseSchema)
}
