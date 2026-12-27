'use client'

import { useState, type KeyboardEvent } from 'react'
import { useTranslations } from 'next-intl'
import { CloseIcon } from '@/components/icons/sign-icons'
import { Button } from '@/components/ds/button'
import { cn } from '@/lib/utils'
import { useNoticesOffer } from '../use-notices-offer'
import { SampleNotice } from './sample-notice'

interface DiscordNoticesOfferProps {
  readonly viewerId: string
  /** The viewer is a member of the Lobby's Squad, and it is not Ready. */
  readonly squadIsOpen: boolean
}

/**
 * The Lobby's offer of Discord Notices: a card above the chat's launcher from 640px, a sheet at the bottom
 * below it. It is not a dialog: it takes no focus and the page stays usable, so it is announced instead. It
 * is on the page from the first time it shows, which is when its picture loads.
 */
export function DiscordNoticesOffer({ viewerId, squadIsOpen }: DiscordNoticesOfferProps) {
  const t = useTranslations('settings.offer')
  const tDs = useTranslations('ds')
  const { offered, covered, decline, turnOn } = useNoticesOffer(viewerId, squadIsOpen)
  const [escaped, setEscaped] = useState(false)
  const visible = offered && !covered
  const [shown, setShown] = useState(visible)
  if (visible && !shown) setShown(true)

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    setEscaped(true)
    decline()
  }

  return (
    <>
      {/* It keeps its words while a dialog covers the offer, so they are read once. */}
      <p role="status" className="sr-only">
        {offered && shown && t('title')}
      </p>
      {shown && (
        <aside
          aria-label={t('label')}
          hidden={!visible}
          onKeyDown={handleKeyDown}
          className={cn(
            'bg-raised text-text fixed inset-x-0 bottom-0 z-45 flex max-h-[85dvh] flex-col shadow-[0_0_0_1px_rgba(255,255,255,0.06),0_-24px_60px_-20px_rgba(0,0,0,0.9)]',
            'sm:right-5 sm:bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+3.75rem)] sm:left-auto sm:max-h-[calc(100dvh-7rem)] sm:w-87 sm:shadow-[0_0_0_1px_rgba(255,255,255,0.06),0_24px_60px_-20px_rgba(0,0,0,0.9)]',
            'transition-[opacity,translate,display] transition-discrete duration-280 ease-out',
            'starting:opacity-0 motion-safe:starting:translate-y-full sm:motion-safe:starting:translate-y-4',
            !visible && 'opacity-0 motion-safe:translate-y-full sm:motion-safe:translate-y-4',
            // Escape and whatever covers the offer take its place at once.
            !visible && (escaped || covered ? 'duration-0' : 'duration-180')
          )}
        >
          <Button
            variant="ghost"
            icon={<CloseIcon />}
            aria-label={tDs('close')}
            onClick={decline}
            className="bg-raised text-text-3 absolute top-1.5 right-1.5 z-10"
          />
          <div className="min-h-0 overflow-y-auto scrollbar-thin px-4 pt-5 sm:px-4.5 sm:pt-4.5">
            <h2 className="font-display mb-1.5 pr-9 text-[25px]/6.5 font-black uppercase">
              {t('title')}
            </h2>
            <p className="text-text-3 mb-3.5 text-sm/5">{t('body')}</p>
            <SampleNotice />
          </div>
          <div className="flex gap-2 px-4 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-4.5 sm:pb-4.5">
            <Button onClick={turnOn} className="flex-1">
              {t('turnOn')}
            </Button>
            <Button
              variant="secondary"
              onClick={decline}
              className="hover-fine:bg-white/12 bg-white/6"
            >
              {t('notNow')}
            </Button>
          </div>
        </aside>
      )}
    </>
  )
}
