import { useEffect, useRef } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useLeaveSignedOut } from '@/hooks/use-leave-signed-out'
import { holdSessionEndedReload, reloadAfterSessionEnded } from '@/lib/realtime-update'
import { deleteAccount, deletionProblem } from './account-deletion'

/**
 * Deletes the viewer's account and leaves as a sign-out does. The server closes this tab's sockets as
 * soon as it has answered, so the reload that follows such a close is held from the request until the
 * page that asked is gone, or until the deletion fails.
 */
export function useDeleteAccount(viewerId: string) {
  const leaveSignedOut = useLeaveSignedOut()
  // Also marks the request in progress: a second press can come before the first one renders.
  const releaseRef = useRef<(() => boolean) | null>(null)

  useEffect(
    () => () => {
      releaseRef.current?.()
    },
    []
  )

  const { mutate, isPending, error, reset } = useMutation({
    mutationFn: () => deleteAccount(viewerId),
    onSuccess: leaveSignedOut,
    onError: () => {
      const sessionEnded = releaseRef.current?.()
      releaseRef.current = null
      if (sessionEnded) reloadAfterSessionEnded()
    },
  })

  return {
    deleting: isPending,
    problem: error && deletionProblem(error),
    clearProblem: reset,
    confirmDeletion: () => {
      if (releaseRef.current) return
      releaseRef.current = holdSessionEndedReload()
      mutate()
    },
  } as const
}
