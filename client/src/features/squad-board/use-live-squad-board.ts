import { useState } from 'react'
import { WS_URL } from '@/env'
import { useWebSocket } from '@/hooks/use-websocket'
import { useDiscardFailedBoardReads, useSquadBoardBaseline } from './use-squad-board-data'
import { useSquadBoardEvents } from './use-squad-board-events'

/**
 * What a view of the board's list keeps while it is on screen: the realtime channel that keeps the list
 * authoritative, the update count its readers start from (see `useSquadBoardBaseline`) and the retry of
 * a failed read. A retry changes `attempt`, which keys the view's error boundaries, so they leave the
 * failure they showed. `on` listens on the same socket.
 */
export function useLiveSquadBoard() {
  const discardFailedReads = useDiscardFailedBoardReads()
  const baseline = useSquadBoardBaseline()
  const [attempt, setAttempt] = useState(0)
  const retry = () => {
    discardFailedReads()
    setAttempt((current) => current + 1)
  }

  const { on, subscribe } = useWebSocket(WS_URL)
  useSquadBoardEvents({ subscribe })

  return { baseline, attempt, retry, on }
}
