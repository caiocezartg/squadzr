import 'server-only'
import { notFound } from 'next/navigation'
import { canAccessAdminPanel, hasFullAdminAccess, type SessionDto } from '@squadzr/schemas'
import { getRequestSession } from './session'

/**
 * The session of a viewer whose role passes `allowed`, else not-found, so the panel is never
 * revealed. Fails closed (the root layout's session read fails open), the read is React-cached, and
 * the API checks the role again on every `/api/admin/*` call.
 */
async function requireSessionWithRole(allowed: (role: string) => boolean): Promise<SessionDto> {
  let session: SessionDto | null
  try {
    session = await getRequestSession()
  } catch {
    return notFound()
  }

  if (!session || !allowed(session.user.role)) return notFound()
  return session
}

/** The gate of the panel itself and of every page a moderator may open: a moderator, an admin or the owner. */
export function requireAdminSession(): Promise<SessionDto> {
  return requireSessionWithRole(canAccessAdminPanel)
}

/** The gate of the admin-only pages (Audit, Catalog Import): an admin or the owner. A moderator gets not-found. */
export function requireFullAdminSession(): Promise<SessionDto> {
  return requireSessionWithRole(hasFullAdminAccess)
}
