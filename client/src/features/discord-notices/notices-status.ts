import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { discordNoticesStatusSchema, type DiscordNoticesStatusDto } from '@squadzr/schemas'
import { api } from '@/lib/api'
import { NOTICES_PATH, noticesStatusQueryKey } from './notices-contract'

/** Whether the viewer gets Discord Notices. A status already read shows at once and is read again behind it. */
export function useNoticesStatus({ enabled = true }: { readonly enabled?: boolean } = {}) {
  return useQuery({
    queryKey: noticesStatusQueryKey,
    queryFn: ({ signal }) => api.get(NOTICES_PATH, discordNoticesStatusSchema, signal),
    enabled,
  })
}

/**
 * Keeps the status the server sent with the page for as long as the shell is up, so a Lobby opened later
 * still knows it. It never reads: a read that lands while the Lobby hydrates would not match its HTML.
 */
export function useKeepNoticesStatus(): void {
  useNoticesStatus({ enabled: false })
}

/** Writes the status a command left behind. A read still running started before it, so it is dropped. */
export function useWriteNoticesStatus(): (status: DiscordNoticesStatusDto) => Promise<void> {
  const queryClient = useQueryClient()

  return useCallback(
    async (status) => {
      await queryClient.cancelQueries({ queryKey: noticesStatusQueryKey })
      queryClient.setQueryData(noticesStatusQueryKey, status)
    },
    [queryClient]
  )
}
