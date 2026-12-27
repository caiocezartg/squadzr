'use client'

import { useTranslations } from 'next-intl'
import { DiscordNoticesSection } from '@/features/discord-notices'
import { useSession } from '@/hooks/use-session'
import { AccountSection } from './account-section'
import { SettingsSignIn } from './settings-sign-in'

/** The viewer's account and what they choose about it, one section under the other. */
export function SettingsPage() {
  const t = useTranslations('settings')
  const session = useSession()

  if (!session?.user) return <SettingsSignIn />

  return (
    <div className="mx-auto flex max-w-304 flex-col gap-7 px-4 pt-6 pb-12 sm:px-6 lg:px-10 lg:pt-7.5">
      <h1 className="type-page-title max-sm:text-[44px]">{t('title')}</h1>
      <AccountSection user={session.user} />
      <DiscordNoticesSection />
    </div>
  )
}
