import 'server-only'
import {
  adminUserResponseSchema,
  adminUsersResponseSchema,
  type AdminUserResponse,
  type AdminUsersResponse,
} from '@squadzr/schemas'
import type { RequestViewer } from './viewer'
import { readAsViewer } from './viewer-read'

/**
 * One page of the users as the admin who sent the request may read it. The response is that admin's
 * data, so it is read per request and never cached. Any failure throws.
 */
export function loadAdminUsers(
  viewer: RequestViewer,
  search: string,
  page: number
): Promise<AdminUsersResponse> {
  const params = new URLSearchParams({ page: String(page) })
  if (search) params.set('q', search)
  return readAsViewer(viewer, `/api/admin/users?${params.toString()}`, adminUsersResponseSchema)
}

/** One user's page, read the same way. */
export function loadAdminUser(viewer: RequestViewer, id: string): Promise<AdminUserResponse> {
  return readAsViewer(viewer, `/api/admin/users/${encodeURIComponent(id)}`, adminUserResponseSchema)
}
