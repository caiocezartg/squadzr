import 'server-only'
import type { QueryClient } from '@tanstack/react-query'
import { discordNoticesStatusSchema } from '@squadzr/schemas'
import { prefetchLogged } from '@/lib/server/prefetch-logged'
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

  const read = prefetchLogged(queryClient, noticesStatusQueryKey, 'Discord Notices', () =>
    readAsViewer(viewer, NOTICES_PATH, discordNoticesStatusSchema)
  )
  await Promise.race([read, pageReads])

  // Sent as pending, it could land while the browser hydrates HTML that was rendered without it.
  if (queryClient.getQueryData(noticesStatusQueryKey) === undefined) {
    queryClient.removeQueries({ queryKey: noticesStatusQueryKey })
  }
}
