import 'server-only'
import { roomsResponseSchema, type RoomsResponse } from '@squadzr/schemas'
import type { RequestViewer } from './viewer'
import { readAsViewer } from './viewer-read'

/**
 * The complete Squad Board list as the viewer sees it: every open squad, with `isMember` on the
 * squads the viewer belongs to. The response is that viewer's data, so it is read per request and
 * never cached. A failed read throws.
 */
export function loadSquadBoard(viewer: RequestViewer): Promise<RoomsResponse> {
  return readAsViewer(viewer, '/api/rooms', roomsResponseSchema)
}
