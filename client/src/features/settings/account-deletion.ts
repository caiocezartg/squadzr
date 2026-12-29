import { deleteAccountResponseSchema, playerProfileResponseSchema } from '@squadzr/schemas'
import { ApiClientError, api } from '@/lib/api'
import { isUnauthorized } from '@/lib/api-contract'

export type DeletionProblem = 'owner' | 'signed_out' | 'other_account' | 'unconfirmed'

/**
 * Deletes the viewer's account. The server may have deleted it although the call failed: the answer was
 * lost, or another tab deleted it first. So a failure counts only while the account can still be read.
 *
 * The request names the person this page shows. Another tab may have signed in as someone else, and the
 * server then deletes nobody.
 */
export async function deleteAccount(viewerId: string): Promise<void> {
  try {
    await api.delete(
      `/api/users/me?expectedUserId=${encodeURIComponent(viewerId)}`,
      deleteAccountResponseSchema
    )
  } catch (error) {
    if (isOwnerRefusal(error) || isOtherAccount(error) || !(await isAccountGone(viewerId)))
      throw error
  }
}

export function deletionProblem(error: unknown): DeletionProblem {
  if (isOwnerRefusal(error)) return 'owner'
  if (isOtherAccount(error)) return 'other_account'
  return isUnauthorized(error) ? 'signed_out' : 'unconfirmed'
}

function isOtherAccount(error: unknown): boolean {
  return error instanceof ApiClientError && error.code === 'ACCOUNT_CHANGED'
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
