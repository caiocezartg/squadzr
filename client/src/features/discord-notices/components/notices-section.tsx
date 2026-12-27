'use client'

import { useTranslations } from 'next-intl'
import { SettingsRow } from '@/components/ds/settings-row'
import { useNoticesStatus } from '../notices-status'
import { useNoticesActivation } from '../use-notices-activation'
import { NoticesRow } from './notices-row'
import { RowProblem } from './row-problem'

/**
 * Discord Notices on the Settings page. The activation lives above the status, because a return from
 * Discord activates while a new document still reads it.
 */
export function DiscordNoticesSection() {
  const t = useTranslations('settings.notices')
  const { data: status, isError, refetch } = useNoticesStatus()
  const activation = useNoticesActivation()

  if (!status) {
    return isError ? (
      <SettingsRow id="discord-notices" name={t('title')} description={t('description')}>
        <div role="alert" className="col-span-full">
          <RowProblem
            text={t('loadError')}
            action={t('tryAgain')}
            onAction={() => void refetch()}
          />
        </div>
      </SettingsRow>
    ) : (
      <div data-testid="discord-notices-skeleton" className="py-4.5">
        <div className="bg-panel h-24 motion-safe:animate-pulse" />
      </div>
    )
  }
  if (!status.available) return null

  return <NoticesRow status={status} activation={activation} />
}
