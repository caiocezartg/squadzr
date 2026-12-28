'use client'

import { useTranslations } from 'next-intl'
import { SettingsRow } from '@/components/ds/settings-row'
import { useNoticesStatus } from '../notices-status'
import { useNoticesActivation } from '../use-notices-activation'
import { NoticesRow } from './notices-row'
import { RowProblem } from './row-problem'

/**
 * Discord Notices on the Settings page. The activation lives above the status, because a return from
 * Discord activates while a new document still reads it. Key it by the viewer: a command, a wait or a
 * problem belongs to the person who caused it.
 */
export function DiscordNoticesSection({ viewerId }: { readonly viewerId: string }) {
  const t = useTranslations('settings.notices')
  const { data: status, isError, refetch } = useNoticesStatus(viewerId)
  const activation = useNoticesActivation(viewerId)

  if (!status) {
    return isError ? (
      <SettingsRow id="discord-notices" name={t('title')} description={t('description')}>
        <RowProblem
          role="alert"
          text={t('loadError')}
          action={{ label: t('tryAgain'), run: () => void refetch() }}
        />
      </SettingsRow>
    ) : (
      <div data-testid="discord-notices-skeleton" className="py-4.5">
        <div className="bg-panel h-24 motion-safe:animate-pulse" />
      </div>
    )
  }
  if (!status.available) return null

  return <NoticesRow viewerId={viewerId} status={status} activation={activation} />
}
