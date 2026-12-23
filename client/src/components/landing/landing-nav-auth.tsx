'use client'

import { useLocale, useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import { DiscordIcon } from '@/components/ui/icons'
import { useSession } from '@/hooks/use-session'
import { writeLocaleCookie } from '@/i18n/locale-cookie'
import { DEFAULT_LOCALE, type Locale } from '@/i18n/locales'
import { localizedPath } from '@/i18n/public-paths'
import { signInWithDiscord } from '@/lib/auth-client'

/**
 * Where the nav's sign-in returns: the board from the English landing, and the landing itself from
 * a translated one (`/pt-br` returns to `/pt-br`), which then shows the signed-in viewer the board.
 */
function signInReturnPath(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? '/squads' : localizedPath('/', locale)
}

interface LandingNavAuthProps {
  /** Where sign-in returns, for a page that keeps its visitor; the landing's own rule without it. */
  readonly returnPath?: string
  readonly className?: string
}

/**
 * The nav's account action, on the landing and on a Game Page: a visitor signs in with Discord, and
 * a signed-in viewer gets a link to the board. The session is seeded by the server, so the server
 * HTML already has the right one. Sign-in first keeps the page's language as the visitor's choice,
 * so the app opens in the language the visitor was reading after the Discord round trip.
 */
export function LandingNavAuth({ returnPath, className }: LandingNavAuthProps) {
  const t = useTranslations('landing.nav')
  const locale = useLocale()
  const session = useSession()

  if (session?.user) {
    return (
      <Button href="/squads" variant="secondary" className={className}>
        {t('board')}
      </Button>
    )
  }

  return (
    <Button
      variant="discord"
      icon={<DiscordIcon />}
      className={className}
      onClick={() => {
        writeLocaleCookie(locale)
        void signInWithDiscord(returnPath ?? signInReturnPath(locale))
      }}
    >
      {t('signIn')}
    </Button>
  )
}
