import { useCallback, useState } from 'react'
import { useNoticesStatus } from './notices-status'
import { isOfferDismissed, writeOfferDismissed } from './offer-cookie'

export interface NoticesOffer {
  /**
   * `spent` has nothing to offer any more, and `dismissed` was closed by the person. Both are blank, and keep
   * the space of the row where something beside or below it would move.
   */
  readonly state: 'shown' | 'spent' | 'dismissed'
  readonly dismiss: () => void
}

/**
 * The offer of Discord Notices to a member of a Squad, or `null` with nothing to offer. Call it where the
 * page around the offer first paints: an offer that is not known by then never comes, so nothing on screen
 * moves. The status is still read, and the next Lobby knows it.
 */
export function useNoticesOffer(viewerId: string, squadIsOpen: boolean): NoticesOffer | null {
  const [dismissed, setDismissed] = useState(
    () => typeof document !== 'undefined' && isOfferDismissed(document.cookie)
  )
  const { data: status } = useNoticesStatus(viewerId, { enabled: !dismissed })
  const offered = squadIsOpen && status?.available === true && !status.enabled
  const [knownAtFirstPaint] = useState(offered && !dismissed)

  const dismiss = useCallback(() => {
    setDismissed(true)
    writeOfferDismissed()
  }, [])

  if (!knownAtFirstPaint || !squadIsOpen) return null
  if (dismissed) return { state: 'dismissed', dismiss }
  return { state: offered ? 'shown' : 'spent', dismiss }
}
