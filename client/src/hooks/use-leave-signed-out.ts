import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { useEndSession } from '@/hooks/use-session'
import { localizedPath } from '@/i18n/public-paths'
import { useAppNavigation } from '@/lib/navigation'

/**
 * Takes the player out of the signed-in state once the server has ended their session, without a full
 * page load: it drops the session and the query cache, and the screens that own a socket close it as
 * they unmount (the app does not set `cacheComponents`, which would keep them hidden instead). The
 * player lands on the landing in their language (`/pt-br` directly, not through the root's redirect).
 *
 * The refresh comes after the navigation, because a navigation discards a pending refresh. It also
 * invalidates the segment cache and BFCache, which may hold signed-in data.
 */
export function useLeaveSignedOut(): () => void {
  const locale = useLocale()
  const router = useRouter()
  const queryClient = useQueryClient()
  const endSession = useEndSession()
  const navigate = useAppNavigation()

  return useCallback(() => {
    endSession()
    queryClient.clear()
    navigate(localizedPath('/', locale))
    router.refresh()
  }, [endSession, locale, navigate, queryClient, router])
}
