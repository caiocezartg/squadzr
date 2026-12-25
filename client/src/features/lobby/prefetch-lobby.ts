import 'server-only'
import type { QueryClient } from '@tanstack/react-query'
import { prefetchLogged } from '@/lib/server/prefetch-logged'
import type { RequestViewer } from '@/lib/server/viewer'
import { viewerSquadSource } from './server-squad-source'
import { readSquadDetails, squadQueryKey } from './squad-details'

/**
 * Starts the Lobby's Squad read in the request's query client, for the viewer. Nothing is awaited, so the
 * page renders at once: a read still running when the page's state is taken reaches the browser as a
 * pending query, and the Lobby suspends on it only where it has no data. A failed read is logged, and the
 * browser reads the Squad again.
 */
export function prefetchLobby(
  queryClient: QueryClient,
  viewer: RequestViewer,
  squadCode: string
): void {
  void prefetchLogged(queryClient, squadQueryKey(squadCode), 'Lobby', () =>
    readSquadDetails(viewerSquadSource(viewer), squadCode)
  )
}
