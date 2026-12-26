import 'server-only'
import type { QueryClient } from '@tanstack/react-query'
import type { AdminGamesParams } from '@/lib/admin-games-path'
import {
  loadAdminGame,
  loadAdminGames,
  loadAdminGamesSummary,
} from '@/lib/server/admin-catalog-games'
import { prefetchLogged } from '@/lib/server/prefetch-logged'
import type { RequestViewer } from '@/lib/server/viewer'
import { adminGameQueryKey, adminGamesQueryKey, adminGamesSummaryQueryKey } from './games-query'

/**
 * Reads the page of the Games list the URL asks for and the tab's summary, together, so both are in
 * the HTML the server sends. The server bounds each read at two seconds.
 */
export async function prefetchAdminGamesAndWait(
  queryClient: QueryClient,
  viewer: RequestViewer,
  params: AdminGamesParams
): Promise<void> {
  await Promise.all([
    prefetchLogged(queryClient, adminGamesQueryKey(params), 'Games', () =>
      loadAdminGames(viewer, params)
    ),
    prefetchLogged(queryClient, adminGamesSummaryQueryKey(), 'Games summary', () =>
      loadAdminGamesSummary(viewer)
    ),
  ])
}

/** The same for one game's page. */
export function prefetchAdminGameAndWait(
  queryClient: QueryClient,
  viewer: RequestViewer,
  id: string
): Promise<void> {
  return prefetchLogged(queryClient, adminGameQueryKey(id), 'Game', () => loadAdminGame(viewer, id))
}
