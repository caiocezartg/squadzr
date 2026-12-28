import { useTranslations } from 'next-intl'
import { SquadsIcon } from '@/components/icons/squad-icons'
import { Button } from '@/components/ds/button'
import { NoticeScreen } from '@/components/ds/notice-screen'
import { DiscordIcon } from '@/components/ui/icons'
import { useInstallReturn } from '@/features/discord-notices'
import { signInWithDiscord } from '@/lib/auth-client'

/** What a visitor sees instead of their settings: sign-in with Discord, which comes back here. */
export function SettingsSignIn() {
  const t = useTranslations('settings.signInPrompt')
  // The session may have ended while the person was on Discord. The return leaves the URL all the same.
  useInstallReturn()

  return (
    <NoticeScreen
      mark={<DiscordIcon aria-hidden="true" className="text-discord-soft size-20" />}
      title={t('title')}
      description={t('description')}
      // The shell's top bar is 3.5rem below 1024px; from there up the page has no bar above it.
      className="min-h-[calc(100dvh-3.5rem)] lg:min-h-dvh"
    >
      <Button
        variant="discord"
        full
        icon={<DiscordIcon />}
        className="sm:w-auto"
        onClick={() => void signInWithDiscord('/settings')}
      >
        {t('signIn')}
      </Button>
      <Button href="/squads" variant="secondary" full icon={<SquadsIcon />} className="sm:w-auto">
        {t('exploreSquads')}
      </Button>
    </NoticeScreen>
  )
}
