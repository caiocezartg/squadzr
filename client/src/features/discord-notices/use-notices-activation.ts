import { useCallback, useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useLocale } from 'next-intl'
import { discordNoticesStatusSchema, type EnableDiscordNoticesInput } from '@squadzr/schemas'
import { api } from '@/lib/api'
import {
  activationProblem,
  isUnavailable,
  retryWaitMs,
  type ActivationProblem,
} from './activation-problem'
import { NOTICES_PATH, noticesStatusQueryKey } from './notices-contract'
import { useWriteNoticesStatus } from './notices-status'
import { useInstallReturn } from './use-install-return'

/** What Discord returned after an install; empty when notices are turned back on. */
type ActivationInput = Pick<EnableDiscordNoticesInput, 'code'>

export interface NoticesActivation {
  readonly activating: boolean
  readonly problem: ActivationProblem | null
  /** When another try is allowed, in epoch milliseconds; `null` when it is allowed now. */
  readonly retryAt: number | null
  /** Turns notices on with no install. */
  readonly activate: () => void
  /** Repeats the call that failed, with its code: an outage usually leaves the code unspent. */
  readonly retry: () => void
}

/**
 * Turns Discord Notices on. A return from Discord activates by itself, once; every other activation is a
 * button's.
 */
export function useNoticesActivation(viewerId: string): NoticesActivation {
  const locale = useLocale()
  const queryClient = useQueryClient()
  const writeStatus = useWriteNoticesStatus(viewerId)
  const installReturn = useInstallReturn()
  const [retryAt, setRetryAt] = useState<number | null>(null)

  const { mutate, error, isPending, variables } = useMutation({
    mutationFn: ({ code }: ActivationInput) =>
      api.post(NOTICES_PATH, { locale, code }, discordNoticesStatusSchema),
    onMutate: () => setRetryAt(null),
    onSuccess: writeStatus,
    onError: (failure) => {
      const waitMs = retryWaitMs(failure)
      if (waitMs > 0) setRetryAt(Date.now() + waitMs)
      if (isUnavailable(failure)) {
        void queryClient.invalidateQueries({ queryKey: noticesStatusQueryKey(viewerId) })
      }
    },
  })

  useEffect(() => {
    if (installReturn?.kind === 'installed') mutate({ code: installReturn.code })
  }, [installReturn, mutate])

  const cancelled = installReturn?.kind === 'not_added'
  return {
    activating: isPending,
    problem: error ? activationProblem(error) : cancelled ? 'not_added' : null,
    retryAt,
    activate: useCallback(() => mutate({}), [mutate]),
    retry: useCallback(() => mutate(variables ?? {}), [mutate, variables]),
  }
}
