'use client'

import { useTranslations } from 'next-intl'
import { CloseIcon } from '@/components/icons/sign-icons'
import { Button } from '@/components/ds/button'
import { cn } from '@/lib/utils'
import type { NoticesOffer } from '../use-notices-offer'

interface DiscordNoticesOfferProps {
  readonly offer: NoticesOffer
}

/**
 * One line that offers Discord Notices and opens Settings. A dismissed one leaves the page where the Lobby
 * is one column. Beside the cover it only goes blank: the cover is as tall as the panels, and would jump.
 */
export function DiscordNoticesOffer({ offer }: DiscordNoticesOfferProps) {
  const t = useTranslations('settings.offer')

  return (
    <aside
      aria-label={t('label')}
      className={cn(
        'text-text-3 flex items-center justify-between gap-4 text-sm font-medium',
        offer.state !== 'shown' && 'invisible',
        offer.state === 'dismissed' && 'max-lg:hidden'
      )}
    >
      {/* Under 37rem the link wraps below the text, which then needs its own space above. */}
      <p className="flex flex-wrap items-center gap-x-1.5 pt-3 @min-[37rem]:pt-0">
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
        className="text-muted -mr-3.5"
      />
    </aside>
  )
}
