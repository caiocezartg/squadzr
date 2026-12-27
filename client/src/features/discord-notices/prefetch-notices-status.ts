import 'server-only'
import type { QueryClient } from '@tanstack/react-query'
import { discordNoticesStatusSchema } from '@squadzr/schemas'
import { isUnauthorized } from '@/lib/api-contract'
import { getRequestSession } from '@/lib/server/session'
import type { RequestViewer } from '@/lib/server/viewer'
import { readAsViewer } from '@/lib/server/viewer-read'
import { NOTICES_PATH, noticesStatusQueryKey } from './notices-contract'
import { isOfferDismissed } from './offer-cookie'

/**
 * Reads the viewer's Discord Notices with the page, so a Lobby knows whether to offer them as it paints.
 * It never holds the page: a read still running once `pageReads` settle is left out, and the browser reads
 * the status itself. A browser that dismissed the offer needs nothing early.
 */
export async function prefetchNoticesStatus(
  queryClient: QueryClient,
  viewer: RequestViewer,
  pageReads: Promise<unknown>
): Promise<void> {
  if (isOfferDismissed(viewer.cookie)) return

  await Promise.race([sendStatus(queryClient, viewer), pageReads])
}

/**
 * Writes the status under the person the request's session names. Both reads start together, so the name
 * adds no wait. Nothing is written before both land: a pending query could settle while the browser
 * hydrates HTML that was rendered without it.
 */
async function sendStatus(queryClient: QueryClient, viewer: RequestViewer): Promise<void> {
  try {
    const [session, status] = await Promise.all([
      getRequestSession(),
      readAsViewer(viewer, NOTICES_PATH, discordNoticesStatusSchema),
    ])
    if (session) queryClient.setQueryData(noticesStatusQueryKey(session.user.id), status)
  } catch (error) {
    // A cookie whose session ended: the page renders signed out.
    if (isUnauthorized(error)) return
    console.error('Discord Notices read failed; the browser reads it instead:', error)
  }
}
