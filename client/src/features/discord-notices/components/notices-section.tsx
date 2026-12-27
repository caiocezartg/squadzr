'use client'

import { useTranslations } from 'next-intl'
import { LoadError } from '@/components/ds/load-error'
import { useNoticesStatus } from '../notices-status'
import { useNoticesActivation } from '../use-notices-activation'
import { NoticesPanel } from './notices-panel'

/**
 * The Discord Notices section of the Settings page. The activation lives above the status, because a
 * return from Discord activates while a new document still reads it.
 */
export function DiscordNoticesSection() {
  const t = useTranslations('settings.notices')
  const { data: status, isError, refetch } = useNoticesStatus()
  const activation = useNoticesActivation()

  if (!status) {
    return isError ? (
      <LoadError
        message={t('loadError')}
        retryLabel={t('tryAgain')}
        onRetry={() => void refetch()}
      />
    ) : (
      <div
        data-testid="discord-notices-skeleton"
        className="bg-panel h-160 motion-safe:animate-pulse sm:h-90"
      />
    )
  }
  if (!status.available) return null

  return <NoticesPanel status={status} activation={activation} />
}
