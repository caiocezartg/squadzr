import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import type { RealtimeStatus } from '@/lib/ws-client'

interface ConnectionStatusProps {
  status: RealtimeStatus
}

/**
 * Hidden while live. "Disconnected" only after a connection was open, so a first load never flashes
 * it. Dot-only layout keeps the text for assistive tech and tooltip.
 */
export function ConnectionStatus({ status }: ConnectionStatusProps) {
  const t = useTranslations('realtime')
  const [wasOpen, setWasOpen] = useState(false)
  if (status === 'open' && !wasOpen) setWasOpen(true)

  const lost = status === 'closed' && wasOpen
  if (status !== 'reconnecting' && !lost) return null

  const label = lost ? t('disconnected') : t('reconnecting')

  return (
    <span
      role="status"
      title={label}
      className={cn(
        'font-mono inline-flex min-h-11 min-w-11 items-center justify-center gap-2 text-[11.5px] font-bold tracking-[0.08em] whitespace-nowrap uppercase @min-[45rem]:px-3',
        lost ? 'bg-danger-ground text-danger' : 'bg-amber/10 text-amber'
      )}
    >
      <span aria-hidden="true" className="size-1.75 rounded-full bg-current" />
      <span className="sr-only @min-[45rem]:not-sr-only">{label}</span>
    </span>
  )
}
