import { useMutation } from '@tanstack/react-query'
import type { DiscordNoticesStatusDto } from '@squadzr/schemas'
import { api } from '@/lib/api'
import { isUnauthorized } from '@/lib/api-contract'
import { NOTICES_PATH } from './notices-contract'
import { useWriteNoticesStatus } from './notices-status'

/** Turns Discord Notices off. The bot stays on the person's account, so they turn back on directly. */
export function useTurnOff(viewerId: string, status: DiscordNoticesStatusDto) {
  const writeStatus = useWriteNoticesStatus(viewerId)
  const { mutate, isPending, error } = useMutation({
    mutationFn: () => api.delete(NOTICES_PATH),
    onSuccess: () => writeStatus({ ...status, enabled: false, disabledReason: 'user' }),
  })

  return {
    turningOff: isPending,
    problem: error && (isUnauthorized(error) ? 'signed_out' : 'failed'),
    turnOff: () => mutate(),
  } as const
}
