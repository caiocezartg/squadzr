'use client'

import { useMutation } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import type { DiscordNoticesStatusDto } from '@squadzr/schemas'
import { CheckIcon, SpinnerIcon, WarningIcon } from '@/components/icons/sign-icons'
import { Button } from '@/components/ds/button'
import { DiscordIcon } from '@/components/ui/icons'
import { api } from '@/lib/api'
import { getUserFriendlyError } from '@/lib/error-messages'
import { notifyError } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { nextStep, type ActivationProblem } from '../activation-problem'
import { openDiscordInstall } from '../discord-install'
import { NOTICES_PATH, useWriteNoticesStatus } from '../notices-status'
import type { NoticesActivation } from '../use-notices-activation'
import { useTimeUntil } from '../use-time-until'

interface NoticesSwitchProps {
  readonly status: DiscordNoticesStatusDto
  readonly activation: NoticesActivation
}

/**
 * Where notices stand and the one next step. It is one button in every state, and `aria-disabled` rather
 * than `disabled` while it works or waits, so a keyboard user keeps their place.
 */
export function NoticesSwitch({ status, activation }: NoticesSwitchProps) {
  const t = useTranslations('settings.notices')
  const turningOff = useTurnOff(status)
  const on = status.enabled
  const busy = on ? turningOff.busy : activation.activating
  const problem = activation.problem ?? (status.disabledReason === 'refused' ? 'refused' : null)
  const step = useNextStep(status, activation, problem)
  const locked = busy || (!on && step.waiting)

  return (
    <div className="flex flex-col items-start gap-3.5">
      <div role="status" className="empty:hidden">
        {on ? (
          <p className="type-ui flex items-center gap-2.5 text-[17px]/6">
            <CheckIcon aria-hidden="true" className="size-5 shrink-0 stroke-[3]" />
            {t('on')}
          </p>
        ) : (
          !busy &&
          problem && (
            <div className="flex max-w-104 items-start gap-2.5">
              <WarningIcon aria-hidden="true" className="text-amber mt-0.5 size-5 shrink-0" />
              <div>
                <p className="type-ui text-[17px]/6">{t(`problems.${problem}.title`)}</p>
                <p className="text-text-3 mt-0.5 text-sm/5.5 font-medium">
                  {t(`problems.${problem}.text`)}
                </p>
              </div>
            </div>
          )
        )}
      </div>
      <Button
        size={on ? 'md' : 'lg'}
        variant={on ? 'glass' : 'discord'}
        aria-disabled={locked || undefined}
        aria-busy={busy}
        icon={busy ? <SpinnerIcon className="motion-safe:animate-spin" /> : !on && <DiscordIcon />}
        onClick={locked ? undefined : on ? turningOff.turnOff : step.run}
        className={cn('max-sm:w-full', locked && 'bg-track text-text-3 hover-fine:bg-track')}
      >
        {on ? t(busy ? 'turningOff' : 'turnOff') : busy ? t('turningOn') : step.label}
      </Button>
      {!on && step.hint && (
        <p className="text-text-3 max-w-104 text-[13px]/5 font-medium">{step.hint}</p>
      )}
    </div>
  )
}

function useTurnOff(status: DiscordNoticesStatusDto) {
  const t = useTranslations()
  const writeStatus = useWriteNoticesStatus()
  const { mutate, isPending } = useMutation({
    mutationFn: () => api.delete(NOTICES_PATH),
    onSuccess: () => writeStatus({ ...status, enabled: false, disabledReason: 'user' }),
    onError: (error) => notifyError(getUserFriendlyError(error, t)),
  })

  return { busy: isPending, turnOff: () => mutate() }
}

interface NextStepView {
  readonly label: string
  /** What the click sets off outside this page; `null` when the problem above already says it. */
  readonly hint: string | null
  readonly waiting: boolean
  readonly run: () => void
}

function useNextStep(
  status: DiscordNoticesStatusDto,
  activation: NoticesActivation,
  problem: ActivationProblem | null
): NextStepView {
  const t = useTranslations('settings.notices')
  const tErrors = useTranslations('errors')
  const secondsLeft = Math.ceil(useTimeUntil(activation.retryAt) / 1_000)

  /** Minutes down to the last one, then seconds, rounded up so the label never promises too early. */
  const retryLabel = () => {
    if (secondsLeft === 0) return t('tryAgain')
    if (secondsLeft <= 60) return t('tryAgainInSeconds', { count: secondsLeft })
    return t('tryAgainInMinutes', { count: Math.ceil(secondsLeft / 60) })
  }

  switch (nextStep(status.disabledReason, problem)) {
    case 'retry':
      return {
        label: retryLabel(),
        hint: null,
        waiting: secondsLeft > 0,
        run: activation.retry,
      }
    case 'activate':
      return { label: t('turnOn'), hint: t('hintDirect'), waiting: false, run: activation.activate }
    case 'install':
      return {
        label: problem === null || problem === 'not_added' ? t('turnOn') : t('addBot'),
        hint: problem === null ? t('hintInstall') : null,
        waiting: false,
        run: () => {
          if (!status.installUrl || !openDiscordInstall(status.installUrl)) {
            notifyError(tErrors('DEFAULT'))
          }
        },
      }
  }
}
