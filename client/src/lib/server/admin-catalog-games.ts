import 'server-only'
import {
  adminGameDetailResponseSchema,
  adminGamesResponseSchema,
  adminGamesSummarySchema,
  type AdminGameDetailResponse,
  type AdminGamesResponse,
  type AdminGamesSummaryDto,
} from '@squadzr/schemas'
import {
  ADMIN_GAMES_SUMMARY_PATH,
  adminGamePath,
  adminGamesPath,
  type AdminGamesParams,
} from '../admin-games-path'
import type { RequestViewer } from './viewer'
import { readAsViewer } from './viewer-read'

/**
 * One page of the catalog's games as the admin who sent the request may read it. The response is that
 * admin's data, so it is read per request and never cached. Any failure throws.
 */
export function loadAdminGames(
  viewer: RequestViewer,
  params: AdminGamesParams
): Promise<AdminGamesResponse> {
  return readAsViewer(viewer, adminGamesPath(params), adminGamesResponseSchema)
}

/** The Games tab's summary, read the same way. */
export function loadAdminGamesSummary(viewer: RequestViewer): Promise<AdminGamesSummaryDto> {
  return readAsViewer(viewer, ADMIN_GAMES_SUMMARY_PATH, adminGamesSummarySchema)
}

/** One game's page, read the same way. */
export function loadAdminGame(viewer: RequestViewer, id: string): Promise<AdminGameDetailResponse> {
  return readAsViewer(viewer, adminGamePath(id), adminGameDetailResponseSchema)
}
