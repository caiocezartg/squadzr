import 'server-only'
import { auditEntriesResponseSchema, type AuditEntriesResponse } from '@squadzr/schemas'
import type { RequestViewer } from './viewer'
import { readAsViewer } from './viewer-read'

/**
 * One page of the audit, newest first, as the admin who sent the request may read it. The response is
 * that admin's data, so it is read per request and never cached. Any failure throws.
 */
export function loadAuditEntries(
  viewer: RequestViewer,
  page: number
): Promise<AuditEntriesResponse> {
  return readAsViewer(viewer, `/api/admin/audit?page=${page}`, auditEntriesResponseSchema)
}
