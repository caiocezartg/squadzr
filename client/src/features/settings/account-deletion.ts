import {
  deleteAccountResponseSchema,
  playerProfileResponseSchema,
  sessionResponseSchema,
} from '@squadzr/schemas'
import { ApiClientError, api } from '@/lib/api'
import { isUnauthorized } from '@/lib/api-contract'
import { getSession } from '@/lib/auth-client'

export type DeletionProblem = 'owner' | 'signed_out' | 'other_account' | 'unconfirmed'

class OtherAccountError extends Error {}

/**
 * Deletes the viewer's account. The server may have deleted it although the call failed: the answer was
 * lost, or another tab deleted it first. So a failure counts only while the account can still be read.
 *
 * The server deletes whoever the cookie says. Another tab may have signed in as someone else since this
 * page last asked, so the session is read once more: the person must be the one the page shows.
 */
export async function deleteAccount(viewerId: string): Promise<void> {
  await refuseOtherAccount(viewerId)
  try {
    await api.delete('/api/users/me', deleteAccountResponseSchema)
  } catch (error) {
    if (isOwnerRefusal(error) || !(await isAccountGone(viewerId))) throw error
  }
}

export function deletionProblem(error: unknown): DeletionProblem {
  if (isOwnerRefusal(error)) return 'owner'
  if (error instanceof OtherAccountError) return 'other_account'
  return isUnauthorized(error) ? 'signed_out' : 'unconfirmed'
}

/** Without a session the request goes on: the server refuses it, and the account may already be gone. */
async function refuseOtherAccount(viewerId: string): Promise<void> {
  const { data, error } = await getSession()
  if (error) throw new Error('The session could not be read before the deletion')
  const session = sessionResponseSchema.parse(data)
  if (session && session.user.id !== viewerId) throw new OtherAccountError()
}

function isOwnerRefusal(error: unknown): boolean {
  return error instanceof ApiClientError && error.code === 'OWNER_CANNOT_DELETE_ACCOUNT'
}

/** The public profile answers 404 for an account that does not exist, with or without a session. */
async function isAccountGone(viewerId: string): Promise<boolean> {
  try {
    await api.get(`/api/users/${encodeURIComponent(viewerId)}/profile`, playerProfileResponseSchema)
    return false
  } catch (error) {
    return error instanceof ApiClientError && error.code === 'USER_NOT_FOUND'
  }
}
