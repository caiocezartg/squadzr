'use client'

import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'

export function SquadPanelSkeleton() {
  const t = useTranslations('admin.squads.panel')

  return (
    <div role="status" aria-label={t('loading')} className="flex flex-col gap-6">
      <div aria-hidden="true" className="grid grid-cols-2 gap-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="bg-raised h-10 animate-pulse" />
        ))}
      </div>
      <div aria-hidden="true" className="flex flex-col gap-2">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="bg-raised h-10 animate-pulse" />
        ))}
      </div>
    </div>
  )
}

/** The Squad closed or left Open after the list was read: there is nothing left to look at. */
export function SquadPanelGone({ onClose }: { readonly onClose: () => void }) {
  const t = useTranslations('admin.squads.panel')

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="type-panel-title-sm text-text">{t('gone.title')}</p>
      <p className="type-body text-text-3">{t('gone.description')}</p>
      <Button variant="secondary" onClick={onClose}>
        {t('gone.action')}
      </Button>
    </div>
  )
}
