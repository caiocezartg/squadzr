'use client'

import { useTranslations } from 'next-intl'
import { CloseIcon } from '@/components/icons/sign-icons'
import { Button } from '@/components/ds/button'
import { DiscordIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import type { NoticesOffer } from '../use-notices-offer'

interface DiscordNoticesOfferProps {
  readonly offer: NoticesOffer
  readonly className?: string
}

/** One line that offers Discord Notices and opens Settings. `useNoticesOffer` says when and where. */
export function DiscordNoticesOffer({ offer, className }: DiscordNoticesOfferProps) {
  const t = useTranslations('settings.offer')

  return (
    <aside
      aria-label={t('label')}
      className={cn(
        'text-text-3 flex items-center gap-3 self-start text-sm font-medium',
        offer.spent && 'invisible',
        className
      )}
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
        onClick={offer.dismiss}
        className="text-muted"
      />
    </aside>
  )
}
