import { useCallback, useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { discordNoticesStatusSchema, type DiscordNoticesStatusDto } from '@squadzr/schemas'
import { useSession } from '@/hooks/use-session'
import { api } from '@/lib/api'
import { NOTICES_PATH, noticesStatusQueryKey } from './notices-contract'

interface NoticesStatusOptions {
  readonly enabled?: boolean
  /** Reads the status again whenever the person comes back to the tab. */
  readonly refetchOnReturn?: boolean
}

/** Whether the viewer gets Discord Notices. A status already read shows at once and is read again behind it. */
export function useNoticesStatus(
  viewerId: string,
  { enabled = true, refetchOnReturn = false }: NoticesStatusOptions = {}
) {
  return useQuery({
    queryKey: noticesStatusQueryKey(viewerId),
    queryFn: ({ signal }) => api.get(NOTICES_PATH, discordNoticesStatusSchema, signal),
    enabled,
    refetchOnWindowFocus: refetchOnReturn && 'always',
  })
}

/** Removes a viewer's status from the browser when the session changes. The shell calls it, on every page. */
export function useForgetNoticesStatus(): void {
  const queryClient = useQueryClient()
  const viewerId = useSession()?.user.id ?? null
  const lastViewerId = useRef(viewerId)

  useEffect(() => {
    const previous = lastViewerId.current
    lastViewerId.current = viewerId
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
