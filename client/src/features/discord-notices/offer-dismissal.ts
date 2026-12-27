import { useCallback, useState } from 'react'

/** localStorage key of the Lobby offer the person dismissed on this browser. */
const DISMISSED_KEY = 'squadzr:discord-notices:offer-dismissed'

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) !== null
  } catch {
    return false
  }
}

/** Whether this browser dismissed the offer. A browser that keeps nothing forgets it with the page. */
export function useOfferDismissal(): { readonly dismissed: boolean; readonly dismiss: () => void } {
  const [dismissed, setDismissed] = useState(readDismissed)

  const dismiss = useCallback(() => {
    setDismissed(true)
    try {
      localStorage.setItem(DISMISSED_KEY, '1')
    } catch {
      // The offer is still gone from this page.
    }
  }, [])

  return { dismissed, dismiss }
}
