'use client'

import { useTranslations } from 'next-intl'

/**
 * The Overview's loading state, only when the cache has never held it: the four tiles and the chart
 * panel, as blocks.
 */
export function OverviewSkeleton() {
  const t = useTranslations('admin.overview')

  return (
    <div role="status" aria-label={t('loading')} className="flex flex-col gap-4.5">
      <div aria-hidden="true" className="grid grid-cols-2 gap-px xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="bg-card h-32.5 animate-pulse" />
        ))}
      </div>
      <div aria-hidden="true" className="bg-card h-105 animate-pulse" />
    </div>
  )
}

/** The chart's loading state, only for a metric and period the cache has never held. */
export function ActivitySkeleton() {
  const t = useTranslations('admin.overview.activity')

  return <div role="status" aria-label={t('loading')} className="bg-card h-[270px] animate-pulse" />
}
