import { useCallback, useSyncExternalStore } from 'react'

const OPEN_DIALOG = '[role="dialog"], [role="alertdialog"]'

/**
 * Whether any dialog, sheet or popover is on the page, wherever it is rendered, until its exit has ended.
 * It reads the page, so nothing that opens one has to report it. It only watches while `watching`.
 */
export function useDialogOpen(watching: boolean): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!watching) return () => {}
      const observer = new MutationObserver(onChange)
      observer.observe(document.body, { childList: true, subtree: true })
      return () => observer.disconnect()
    },
    [watching]
  )

  return useSyncExternalStore(
    subscribe,
    () => watching && document.querySelector(OPEN_DIALOG) !== null,
    () => false
  )
}
