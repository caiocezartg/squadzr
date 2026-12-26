import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { RealtimeChannelHandlers, RealtimeSubscription } from '@/lib/ws-client'
import { mySquadsQueryKey } from './my-squads-cache'

interface UseMySquadsEventsOptions {
  /** Ids of the squads the sidebar lists; an event about any other squad is not the viewer's. */
  readonly squadIds: readonly string[]
  readonly subscribe: (
    subscription: RealtimeSubscription,
    handlers: RealtimeChannelHandlers
  ) => () => void
}

/**
 * Keeps the sidebar's list live on every page, through its own socket. Lobby events
 * (`room_updated`, `room_removed`) read the list again instead of patching it, and so does a
 * restored subscription. Any pushed notification does too, because a lobby event may not reach a
 * viewer who just left the Squad.
 */
export function useMySquadsEvents({ squadIds, subscribe }: UseMySquadsEventsOptions): void {
  const queryClient = useQueryClient()
  const squadIdsRef = useRef(squadIds)
  const hasSubscribedRef = useRef(false)

  useEffect(() => {
    squadIdsRef.current = squadIds
  }, [squadIds])

  useEffect(() => {
    const refresh = () => void queryClient.invalidateQueries({ queryKey: mySquadsQueryKey })
    const refreshIfListed = ({ roomId }: { roomId: string }) => {
      if (squadIdsRef.current.includes(roomId)) refresh()
    }

    return subscribe(
      { type: 'subscribe_lobby' },
      {
        lobby_subscribed: () => {
          if (!hasSubscribedRef.current) {
            hasSubscribedRef.current = true
            return
          }
          refresh()
        },
        room_updated: refreshIfListed,
        room_removed: refreshIfListed,
        notification: refresh,
      }
    )
  }, [subscribe, queryClient])
}
