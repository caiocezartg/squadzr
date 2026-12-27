'use client'

import { useTranslations } from 'next-intl'
import { CloseIcon } from '@/components/icons/sign-icons'
import { Button } from '@/components/ds/button'
import { DiscordIcon } from '@/components/ui/icons'
import { useNoticesStatus } from '../notices-status'
import { useOfferDismissal } from '../offer-dismissal'

/**
 * The Lobby's offer of Discord Notices, for a member of an Open Squad without them. It shows only once
 * the status is known, so the page puts it last, where it moves nothing, and a browser that dismissed it
 * never asks.
 */
export function DiscordNoticesOffer() {
  const t = useTranslations('settings.offer')
  const { dismissed, dismiss } = useOfferDismissal()
  const { data: status } = useNoticesStatus({ enabled: !dismissed })

  if (dismissed || !status?.available || status.enabled) return null

  return (
    <aside
      aria-label={t('label')}
      className="text-text-3 flex items-center gap-3 self-start text-sm font-medium"
    >
      <DiscordIcon aria-hidden="true" className="text-discord-soft size-5 shrink-0" />
      <p className="flex flex-wrap items-center gap-x-1.5">
        {t('text')}
        <Button href="/settings" variant="link" className="-mx-1 px-1">
          {t('open')}
        </Button>
      </p>
      <Button
        variant="ghost"
        icon={<CloseIcon />}
        aria-label={t('dismiss')}
        onClick={dismiss}
        className="text-muted"
      />
    </aside>
  )
}
