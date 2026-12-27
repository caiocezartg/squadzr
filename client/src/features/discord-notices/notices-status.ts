import { useCallback, useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { discordNoticesStatusSchema, type DiscordNoticesStatusDto } from '@squadzr/schemas'
import { useSession } from '@/hooks/use-session'
import { api } from '@/lib/api'
import { NOTICES_PATH, noticesStatusQueryKey } from './notices-contract'

/** Whether the viewer gets Discord Notices. A status already read shows at once and is read again behind it. */
export function useNoticesStatus(
  viewerId: string,
  { enabled = true }: { readonly enabled?: boolean } = {}
) {
  return useQuery({
    queryKey: noticesStatusQueryKey(viewerId),
    queryFn: ({ signal }) => api.get(NOTICES_PATH, discordNoticesStatusSchema, signal),
    enabled,
  })
}

/**
 * Keeps the status the server sent with the page for as long as the shell is up, so a Lobby opened later
 * still knows it. It never reads: a read that lands while the Lobby hydrates would not match its HTML.
 * When the session changes, the previous viewer's status leaves the browser.
 */
export function useKeepNoticesStatus(): void {
  const queryClient = useQueryClient()
  const viewerId = useSession()?.user.id ?? null
  const keptFor = useRef(viewerId)
  // A visitor's entry stays empty: nothing reads or writes it.
  useNoticesStatus(viewerId ?? 'visitor', { enabled: false })

  useEffect(() => {
    const previous = keptFor.current
    keptFor.current = viewerId
    if (previous !== null && previous !== viewerId) {
      queryClient.removeQueries({ queryKey: noticesStatusQueryKey(previous) })
    }
  }, [queryClient, viewerId])
}

/** Writes the status a command left behind. A read still running started before it, so it is dropped. */
export function useWriteNoticesStatus(
  viewerId: string
): (status: DiscordNoticesStatusDto) => Promise<void> {
  const queryClient = useQueryClient()

  return useCallback(
    async (status) => {
      const queryKey = noticesStatusQueryKey(viewerId)
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData(queryKey, status)
    },
    [queryClient, viewerId]
  )
}
