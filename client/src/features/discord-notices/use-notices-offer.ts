import { useCallback, useState } from 'react'
import { useNoticesStatus } from './notices-status'
import { isOfferDismissed, writeOfferDismissed } from './offer-cookie'

export interface NoticesOffer {
  /** `in_place` was known with the first paint; `late` came after it, so it may only go last. */
  readonly timing: 'in_place' | 'late'
  /** It has nothing to offer any more, and only keeps its space, so what is below it does not move. */
  readonly spent: boolean
  readonly dismiss: () => void
}

/**
 * The offer of Discord Notices to a member of a Squad, or `null` with nothing to offer. Call it where the
 * page around the offer first paints: that render decides its place for as long as the page is mounted.
 */
export function useNoticesOffer(viewerId: string, squadIsOpen: boolean): NoticesOffer | null {
  const [dismissed, setDismissed] = useState(
    () => typeof document !== 'undefined' && isOfferDismissed(document.cookie)
  )
  const { data: status } = useNoticesStatus(viewerId, { enabled: !dismissed })
  const offered = squadIsOpen && status?.available === true && !status.enabled
  const [inPlace] = useState(offered && !dismissed)

  const dismiss = useCallback(() => {
    setDismissed(true)
    writeOfferDismissed()
  }, [])

  if (dismissed || !squadIsOpen) return null
  if (inPlace) return { timing: 'in_place', spent: !offered, dismiss }
  return offered ? { timing: 'late', spent: false, dismiss } : null
}
