'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useDialogPresence } from '@/components/ds/use-dialog-presence'
import { PlayerProfileDialog } from './player-profile-dialog'
import { useCloseProfileFromUrl, usePlayerFromUrl } from './use-player-profile-link'

/**
 * `?player=<id>` is the only source of truth. The page never navigates, so the Lobby keeps channel
 * and Presence; the last person stays while the dialog leaves.
 */
export function PlayerProfileLauncher({ children }: { readonly children: ReactNode }) {
  const requested = usePlayerFromUrl()
  const presence = useDialogPresence()
  const closeFromUrl = useCloseProfileFromUrl()
  const { show, hide } = presence

  // The last person asked for, kept after the parameter is gone so the exit transition still has one.
  const [shown, setShown] = useState(requested)
  if (requested && requested !== shown) setShown(requested)

  useEffect(() => {
    if (requested) show()
    else hide()
  }, [requested, show, hide])

  const close = () => {
    hide()
    closeFromUrl()
  }

  return (
    <>
      {children}
      {presence.mounted && shown && (
        <PlayerProfileDialog
          key={presence.key}
          playerId={shown}
          open={presence.open}
          onClose={close}
          onOpenChangeComplete={presence.exited}
        />
      )}
    </>
  )
}
