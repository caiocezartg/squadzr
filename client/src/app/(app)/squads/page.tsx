import type { Metadata } from 'next'
import { HydrationBoundary } from '@tanstack/react-query'
import { SquadBoardPage, prefetchSquadBoard } from '@/features/squad-board/page'
import { prefetchRoute } from '@/lib/query-client'
import { getRequestViewer } from '@/lib/server/viewer'
import { SQUADS_METADATA } from '@/lib/site-metadata'

export const metadata: Metadata = SQUADS_METADATA

/**
 * The Squad Board. The viewer's squads are read on the server but not waited for: a read still
 * running reaches the browser as a pending query, so a client navigation shows the cached squads at
 * once and the board suspends only where it has no data. Each Squad carries its game, so no catalog
 * read is needed.
 */
export default async function SquadsPage() {
  const viewer = await getRequestViewer()
  // The prefetch returns nothing, so `prefetchRoute` does not wait for the reads.
  const state = await prefetchRoute((queryClient) => prefetchSquadBoard(queryClient, viewer))

  return (
    <HydrationBoundary state={state}>
      <SquadBoardPage />
    </HydrationBoundary>
  )
}
