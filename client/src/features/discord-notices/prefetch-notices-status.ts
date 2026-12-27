import 'server-only'
import type { QueryClient } from '@tanstack/react-query'
import { discordNoticesStatusSchema, type DiscordNoticesStatusDto } from '@squadzr/schemas'
import { isUnauthorized } from '@/lib/api-contract'
import { getRequestSession } from '@/lib/server/session'
import type { RequestViewer } from '@/lib/server/viewer'
import { readAsViewer } from '@/lib/server/viewer-read'
import { NOTICES_PATH, noticesStatusQueryKey } from './notices-contract'
import { isOfferDismissed } from './offer-cookie'

/** How much longer than its own reads the page waits for the status. */
const EXTRA_WAIT_MS = 150

interface ViewerStatus {
  readonly viewerId: string
  readonly status: DiscordNoticesStatusDto
}

/**
 * Reads the viewer's Discord Notices with the page, so a Lobby knows whether to offer them as it paints.
 * Every page of the app waits for it, not only a Lobby: a Lobby opened from another page does not load
 * the layout again. A browser that dismissed the offer needs nothing early.
 *
 * Only a status that lands in time is written, under the person the request's session names. The request's
 * client also feeds the page inside the layout, so a later write could reach the browser through it.
 */
export async function prefetchNoticesStatus(
  queryClient: QueryClient,
  viewer: RequestViewer,
  pageReads: Promise<unknown>
): Promise<void> {
  if (isOfferDismissed(viewer.cookie)) return

  const read = await inTime(readViewerStatus(viewer), pageReads)
  if (read) queryClient.setQueryData(noticesStatusQueryKey(read.viewerId), read.status)
}

/** What `read` answers, or `null` when it takes over `EXTRA_WAIT_MS` more than `pageReads`. */
async function inTime<T>(read: Promise<T>, pageReads: Promise<unknown>): Promise<T | null> {
  const isFirst = await Promise.race([read.then(() => true), pageReads.then(() => false)])
  if (isFirst) return read

  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), EXTRA_WAIT_MS)
  })
  return Promise.race([read, limit]).finally(() => clearTimeout(timer))
}

/** The session and the status, read together so that the name adds no wait. It never rejects. */
async function readViewerStatus(viewer: RequestViewer): Promise<ViewerStatus | null> {
  try {
    const [session, status] = await Promise.all([
      getRequestSession(),
      readAsViewer(viewer, NOTICES_PATH, discordNoticesStatusSchema),
    ])
    return session && { viewerId: session.user.id, status }
  } catch (error) {
    // A cookie whose session ended: the page renders signed out.
    if (!isUnauthorized(error)) {
      console.error('Discord Notices read failed; the browser reads it instead:', error)
    }
    return null
  }
}
