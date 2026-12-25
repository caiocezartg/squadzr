import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { useEndSession } from '@/hooks/use-session'
import { localizedPath } from '@/i18n/public-paths'
import { signOut } from '@/lib/auth-client'
import { useAppNavigation } from '@/lib/navigation'
import { notifyError } from '@/lib/notify'

/**
 * Signs out without a full page load: it drops the session and the query cache, and the screens
 * that own a socket close it as they unmount (the app does not set `cacheComponents`, which would
 * keep them hidden instead). The player lands on the landing in their language (`/pt-br` directly,
 * not through the root's redirect).
 *
 * The refresh comes after the navigation, because a navigation discards a pending refresh. It also
 * invalidates the segment cache and BFCache, which may hold signed-in data. A sign-out the server
 * refuses keeps the session and says so.
 */
export function useSignOut(): () => Promise<void> {
  const t = useTranslations()
  const locale = useLocale()
  const router = useRouter()
  const queryClient = useQueryClient()
  const endSession = useEndSession()
  const navigate = useAppNavigation()

  return useCallback(async () => {
    // A rejected call and an error answer both leave the server's session in place.
    const result = await signOut().catch(() => undefined)
    if (!result || result.error) {
      notifyError(t('errors.DEFAULT'))
      return
    }

    endSession()
    queryClient.clear()
    navigate(localizedPath('/', locale))
    router.refresh()
  }, [endSession, locale, navigate, queryClient, router, t])
}
