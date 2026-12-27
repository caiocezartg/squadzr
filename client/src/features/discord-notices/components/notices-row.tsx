'use client'

import { useRef } from 'react'
import { useTranslations } from 'next-intl'
import type { DiscordNoticesStatusDto } from '@squadzr/schemas'
import { SettingsRow } from '@/components/ds/settings-row'
import { Switch } from '@/components/ds/switch'
import { signInWithDiscord } from '@/lib/auth-client'
import { notifyError } from '@/lib/notify'
import { nextStep, type ActivationProblem, type NoticesStep } from '../activation-problem'
import { openDiscordInstall } from '../discord-install'
import type { NoticesActivation } from '../use-notices-activation'
import { useSecondsUntil } from '../use-seconds-until'
import { useTurnOff } from '../use-turn-off'
import { NoticesDetails } from './notices-details'
import { RowProblem } from './row-problem'

const ROW_ID = 'discord-notices'

const PROBLEM_ACTIONS = {
  not_added: 'addBot',
  refused: 'addAgain',
  expired: 'addAgain',
  signed_out: 'signInAgain',
  failed: 'tryAgain',
} as const satisfies Record<Exclude<ActivationProblem, 'wait'>, string>

interface NoticesRowProps {
  readonly viewerId: string
  readonly status: DiscordNoticesStatusDto
  readonly activation: NoticesActivation
}

/**
 * The Discord Notices setting. The switch stands where the server says notices are, never where a click
 * wants them, and a problem's action takes the same step as the switch.
 */
export function NoticesRow({ viewerId, status, activation }: NoticesRowProps) {
  const t = useTranslations('settings.notices')
  const tErrors = useTranslations('errors')
  const switchRef = useRef<HTMLButtonElement>(null)
  const { turningOff, turnOff, problem: turnOffProblem } = useTurnOff(viewerId, status)
  const secondsLeft = useSecondsUntil(activation.retryAt)

  const on = status.enabled
  const busy = on ? turningOff : activation.activating
  const problem = on
    ? turnOffProblem
    : (activation.problem ?? (status.disabledReason === 'refused' ? 'refused' : null))
  const waiting = problem === 'wait' && secondsLeft > 0
  const step = nextStep(status, problem)

  const takeStep: Record<NoticesStep, () => void> = {
    activate: activation.activate,
    retry: activation.retry,
    turn_off: turnOff,
    sign_in: () => void signInWithDiscord('/settings'),
    install: () => {
      if (!status.installUrl || !openDiscordInstall(status.installUrl)) {
        notifyError(tErrors('DEFAULT'))
      }
    },
  }

  /** Minutes down to the last one, then seconds, rounded up so the label never promises too early. */
  const actionLabel = (shown: ActivationProblem) => {
    if (shown !== 'wait') return t(PROBLEM_ACTIONS[shown])
    if (!waiting) return t('tryAgain')
    if (secondsLeft <= 60) return t('tryAgainInSeconds', { count: secondsLeft })
    return t('tryAgainInMinutes', { count: Math.ceil(secondsLeft / 60) })
  }

  return (
    <SettingsRow
      id={ROW_ID}
      name={t('title')}
      description={
        <>
          <p>{t('description')}</p>
          {step === 'install' && !problem && <p>{t('installHint')}</p>}
        </>
      }
      control={
        <Switch
          ref={switchRef}
          checked={on}
          busy={busy}
          locked={waiting}
          onToggle={takeStep[step]}
          aria-labelledby={`${ROW_ID}-name`}
          aria-describedby={`${ROW_ID}-description`}
        />
      }
    >
      <RowProblem
        role="status"
        text={
          busy
            ? t(on ? 'turningOff' : 'turningOn')
            : problem
              ? t(`problems.${on && problem === 'failed' ? 'turn_off_failed' : problem}`)
              : null
        }
        action={
          problem && !busy
            ? {
                label: actionLabel(problem),
                waiting,
                run: () => {
                  // The action leaves with the problem, so the keyboard goes on from the switch.
                  switchRef.current?.focus()
                  takeStep[step]()
                },
              }
            : null
        }
      />
      <NoticesDetails />
    </SettingsRow>
  )
}
