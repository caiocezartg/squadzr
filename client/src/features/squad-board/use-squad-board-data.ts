import { useCallback, useState } from 'react'
import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import type { PublicSquad } from '@/types'
import { discardFailedBoardReads, squadBoardQueryKey } from './squad-board-cache'
import { readSquadBoard } from './squad-board-read'

/**
 * Clears the board's failed reads before the first render, because a suspending reader would
 * rethrow them on a revisit, and returns the command the retry calls. Call it before
 * `useSquadBoardBaseline`, which counts updates.
 */
export function useDiscardFailedBoardReads(): () => void {
  const queryClient = useQueryClient()
  useState(() => discardFailedBoardReads(queryClient))

  return useCallback(() => discardFailedBoardReads(queryClient), [queryClient])
}

/**
 * The list's update count when the board mounted. The view takes it once and passes it to each part
 * of the board that reads the list with suspense, so the count survives a part that suspends on the
 * list and mounts again when the list lands.
 */
export function useSquadBoardBaseline(): number {
  const queryClient = useQueryClient()
  const [baseline] = useState(
    () => queryClient.getQueryState(squadBoardQueryKey)?.dataUpdateCount ?? 0
  )

  return baseline
}

/**
 * The board's squads. It suspends without cached data, and a failed read throws to the error
 * boundary. The list is read again once per visit, because the realtime channel is not subscribed
 * outside the board; a list this visit already updated is not, so the mount after a suspension does
 * not repeat the read it waited on. The contract carries no invite and no roster.
 */
export function useSquadBoardSquads(baseline: number): PublicSquad[] {
  const { data } = useSuspenseQuery({
    queryKey: squadBoardQueryKey,
    queryFn: readSquadBoard,
    refetchOnMount: (query) => (query.state.dataUpdateCount === baseline ? 'always' : false),
    refetchOnWindowFocus: true,
  })

  return data.rooms
}

/**
 * Same cache entry as `useSquadBoardSquads`, but it never suspends or throws: `undefined` while
 * loading or after a failed read.
 */
export function useLoadedBoardSquads(): PublicSquad[] | undefined {
  const { data } = useQuery({ queryKey: squadBoardQueryKey, queryFn: readSquadBoard })

  return data?.rooms
}
