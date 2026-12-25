import 'server-only'
import { myRoomsResponseSchema, type MyRoomsResponse } from '@squadzr/schemas'
import { isUnauthorized } from '@/lib/api-contract'
import type { RequestViewer } from './viewer'
import { readAsViewer } from './viewer-read'

/**
 * The Squads the viewer hosts or belongs to, as Fastify lists them: hosted first, joined next,
 * Ready Squads inside their retention window included. The response is that viewer's data, so it
 * is read per request and never cached. A 401 means the viewer is signed out and reads as `null`;
 * any other failure throws.
 */
export async function loadMySquads(viewer: RequestViewer): Promise<MyRoomsResponse | null> {
  try {
    return await readAsViewer(viewer, '/api/rooms/my', myRoomsResponseSchema)
  } catch (error) {
    if (isUnauthorized(error)) return null
    throw error
  }
}
