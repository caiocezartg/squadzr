import { useState } from 'react'

interface ReadyEntranceInput {
  readonly squadCode: string
  /** The socket has delivered a snapshot. A cached one the Lobby started from does not count: nobody watched it. */
  readonly hasLiveSnapshot: boolean
  readonly isReady: boolean
  /** The viewer is looking at the Squad from outside it: the non-member view. */
  readonly isOutside: boolean
}

/**
 * Enters only if the viewer watched it become Ready: live not-ready then ready, or viewed from
 * outside and then joined. Ready on reload or from a warm cache does not animate; a channel reset
 * forgets.
 */
export function useReadyEntrance({
  squadCode,
  hasLiveSnapshot,
  isReady,
  isOutside,
}: ReadyEntranceInput): boolean {
  const [watchedForming, setWatchedForming] = useState(false)
  // The Squad the viewer last looked at from outside. A join turns that view into the member Lobby.
  const [outsideCode, setOutsideCode] = useState<string | null>(null)

  if (hasLiveSnapshot && !isReady && !watchedForming) setWatchedForming(true)
  if (!hasLiveSnapshot && watchedForming) setWatchedForming(false)
  if (isOutside && outsideCode !== squadCode) setOutsideCode(squadCode)

  const joinedHere = !isOutside && outsideCode === squadCode
  return isReady && (watchedForming || joinedHere)
}
