'use client'

import { useFormatter } from 'next-intl'
import { useTimeAgo } from '@/hooks/use-time-ago'
import { useViewerTimeZone } from '@/hooks/use-viewer-time-zone'

/** A moment as its date and time in the viewer's zone. */
export function useInstantLabel(): (at: string) => string {
  const format = useFormatter()
  const timeZone = useViewerTimeZone()

  return (at) =>
    format.dateTime(new Date(at), {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    })
}

/** How long ago it was, with the full date and time as its tooltip. */
export function RelativeTime({ at }: { readonly at: string }) {
  const label = useInstantLabel()
  const timeAgo = useTimeAgo(at)

  return (
    <time dateTime={at} title={label(at)} className="whitespace-nowrap">
      {timeAgo}
    </time>
  )
}
