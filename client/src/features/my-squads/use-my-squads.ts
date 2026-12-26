import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Squad } from '@/types'
import { mergeMySquads } from './merge-my-squads'
import { mySquadsQueryKey } from './my-squads-cache'
import { readMySquads } from './my-squads-read'

/**
 * The squads the viewer hosts or joined, newest first. The server reads the list for the first
 * render; window focus and `useMySquadsCommands` refresh it. The read does not suspend: nothing is
 * listed until it lands, or if it fails.
 */
export function useMySquads(): readonly Squad[] {
  const { data } = useQuery({
    queryKey: mySquadsQueryKey,
    queryFn: readMySquads,
    refetchOnWindowFocus: true,
  })

  return useMemo(() => mergeMySquads(data), [data])
}
