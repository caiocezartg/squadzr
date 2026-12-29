import { useCallback } from 'react'
import { useTranslations } from 'next-intl'
import { useLeaveSignedOut } from '@/hooks/use-leave-signed-out'
import { signOut } from '@/lib/auth-client'
import { notifyError } from '@/lib/notify'

/** Signs out and leaves for the landing. A sign-out the server refuses keeps the session and says so. */
export function useSignOut(): () => Promise<void> {
  const t = useTranslations()
  const leaveSignedOut = useLeaveSignedOut()

  return useCallback(async () => {
    // A rejected call and an error answer both leave the server's session in place.
    const result = await signOut().catch(() => undefined)
    if (!result || result.error) {
      notifyError(t('errors.DEFAULT'))
      return
    }

    leaveSignedOut()
  }, [leaveSignedOut, t])
}
