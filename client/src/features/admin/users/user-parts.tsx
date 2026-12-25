'use client'

import { useFormatter, useTranslations } from 'next-intl'
import type { UserRole } from '@squadzr/schemas'
import { useViewerTimeZone } from '@/hooks/use-viewer-time-zone'
import { cn } from '@/lib/utils'

const ROLE_PILL: Record<UserRole, string> = {
  owner: 'bg-mint text-mint-ink',
  admin: 'bg-mint/8 text-mint',
  moderator: 'bg-discord-soft/13 text-discord-soft',
  user: 'bg-raised-2 text-muted',
}

export function RolePill({ role }: { readonly role: UserRole }) {
  const t = useTranslations('admin.users.roles')

  return (
    <span
      className={cn(
        'type-label inline-flex px-2 py-1 text-[10.5px] tracking-[0.12em]',
        ROLE_PILL[role]
      )}
    >
      {t(role)}
    </span>
  )
}

export function JoinedDate({ joinedAt }: { readonly joinedAt: string }) {
  const format = useFormatter()
  const timeZone = useViewerTimeZone()

  return (
    <time dateTime={joinedAt} className="whitespace-nowrap">
      {format.dateTime(new Date(joinedAt), { dateStyle: 'medium', timeZone })}
    </time>
  )
}

/** The Discord id in mono, or a dash for a person without a Discord account. */
export function DiscordId({ discordId }: { readonly discordId: string | null }) {
  const t = useTranslations('admin.users')

  if (discordId === null) {
    return (
      <>
        <span aria-hidden="true" className="text-faint">
          —
        </span>
        <span className="sr-only">{t('noDiscord')}</span>
      </>
    )
  }
  return <span className="type-code text-faint break-all">{discordId}</span>
}
