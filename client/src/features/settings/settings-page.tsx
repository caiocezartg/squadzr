'use client'

import { useTranslations } from 'next-intl'
import { DiscordNoticesSection } from '@/features/discord-notices'
import { useSession } from '@/hooks/use-session'
import { AccountSection } from './account-section'
import { DeleteAccountRow } from './delete-account-row'
import { SettingsSignIn } from './settings-sign-in'

/** The viewer's account and what they choose about it, one plain row under the other. */
export function SettingsPage() {
  const t = useTranslations('settings')
  const session = useSession()

  if (!session?.user) return <SettingsSignIn />

  return (
    <div className="mx-auto max-w-304 px-4 pt-6 pb-12 sm:px-6 lg:px-10 lg:pt-7.5">
      <h1 className="type-page-title text-[38px] sm:text-[44px]">{t('title')}</h1>
      <div className="divide-line border-line mt-5 max-w-180 divide-y border-y">
        <AccountSection user={session.user} />
        <DiscordNoticesSection key={session.user.id} viewerId={session.user.id} />
        <DeleteAccountRow key={`delete-${session.user.id}`} user={session.user} />
      </div>
    </div>
  )
}
