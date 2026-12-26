import 'server-only'
import { catalogImportRunsResponseSchema, type CatalogImportRunsResponse } from '@squadzr/schemas'
import type { RequestViewer } from './viewer'
import { readAsViewer } from './viewer-read'

/**
 * One page of the Catalog Import Run history, newest first, as the admin who sent the request may read
 * it. The response is that admin's data, so it is read per request and never cached. Any failure throws.
 */
export function loadCatalogImportRuns(
  viewer: RequestViewer,
  page: number
): Promise<CatalogImportRunsResponse> {
  return readAsViewer(
    viewer,
    `/api/admin/catalog-import/runs?page=${page}`,
    catalogImportRunsResponseSchema
  )
}
