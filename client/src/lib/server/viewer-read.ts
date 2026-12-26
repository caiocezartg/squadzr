import 'server-only'
import type { z } from 'zod'
import { serverApi } from './api'
import type { RequestViewer } from './viewer'

// A slow Fastify holds the page for at most this long; the browser then reads the data itself.
const VIEWER_READ_TIMEOUT_MS = 2_000

/** Reads data that is the viewer's own: sent with their cookie, per request, and never cached. */
export function readAsViewer<T>(
  viewer: RequestViewer,
  path: string,
  schema: z.ZodType<T>
): Promise<T> {
  return serverApi.get(
    path,
    schema,
    { credentials: 'viewer', caching: 'uncached', cookie: viewer.cookie },
    { timeoutMs: VIEWER_READ_TIMEOUT_MS }
  )
}
