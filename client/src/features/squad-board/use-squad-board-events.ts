import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { invalidateSquadBoard, removeSquadFromBoard } from './squad-board-cache'
import { createSquadBoardRefetchScheduler } from './squad-board-refetch-scheduler'
import type { RealtimeChannelHandlers, RealtimeSubscription } from '@/lib/ws-client'

interface UseSquadBoardEventsOptions {
  subscribe: (subscription: RealtimeSubscription, handlers: RealtimeChannelHandlers) => () => void
}

/**
 * Events refetch the board instead of patching it, so a late event cannot bring back a Ready or
 * expired Squad. A removed Squad leaves the screen at once, before the refetch lands. The transport
 * resubscribes by itself, and a restored subscription refetches what was missed.
 */
export function useSquadBoardEvents({ subscribe }: UseSquadBoardEventsOptions): void {
  const queryClient = useQueryClient()
  const hasSubscribedRef = useRef(false)

  useEffect(() => {
    const refetcher = createSquadBoardRefetchScheduler({
      refetch: () => invalidateSquadBoard(queryClient),
    })

    const unsubscribe = subscribe(
      { type: 'subscribe_lobby' },
      {
        lobby_subscribed: () => {
          if (!hasSubscribedRef.current) {
            hasSubscribedRef.current = true
            return
          }
          refetcher.schedule()
        },
        room_created: () => refetcher.schedule(),
        room_updated: () => refetcher.schedule(),
        room_removed: ({ roomId }) => {
          removeSquadFromBoard(queryClient, roomId)
          refetcher.schedule()
        },
      }
    )

    return () => {
      unsubscribe()
      // A pending refetch is dropped: no page is left to receive its
      // response, and the next mount re-reads the board on its own.
      refetcher.cancel()
    }
  }, [subscribe, queryClient])
}
