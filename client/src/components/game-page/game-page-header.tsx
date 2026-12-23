import { useLocale, useTranslations } from 'next-intl'
import { LandingNavAuth } from '@/components/landing/landing-nav-auth'
import { AppLink } from '@/components/layout/app-link'
import { LanguageToggle } from '@/components/layout/language-toggle'
import { gamePagePath, localizedPath } from '@/i18n/public-paths'

/**
 * The Game Page's header, over the page's glow: the logo, the language switch and the account action,
 * whose sign-in returns to this page. It lies over the page and takes no room of its own. The logo
 * scrolls away with the page, so nothing stays over the game. From 901px the switch and the account
 * action stay in view above the squads column: the box that sticks is as tall as that column, so both
 * leave the window together when the footer arrives. Only the logo and the controls take the pointer,
 * and what lies under the rest of the header stays clickable.
 */
export function GamePageHeader({ slug }: { readonly slug: string }) {
  const t = useTranslations('legal.header')
  const locale = useLocale()

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex h-18 items-start justify-between gap-2 px-5 max-[901px]:bg-black/25 max-[359px]:gap-1 min-[901px]:h-full min-[901px]:pr-6 min-[901px]:pl-(--game-pad)">
      <div className="flex h-18 shrink-0 items-center">
        <AppLink
          href={localizedPath('/', locale)}
          aria-label={t('home')}
          className="focus-visible:outline-mint pointer-events-auto block focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          <img src="/squadzr-logo.svg" alt="" className="block w-22 max-[359px]:w-18 sm:w-26" />
        </AppLink>
      </div>
      <div className="min-[901px]:sticky min-[901px]:top-0 min-[901px]:h-svh">
        <div className="flex h-18 items-center gap-2 *:pointer-events-auto max-[359px]:gap-1 sm:gap-4">
          <LanguageToggle fluid={false} bare />
          <LandingNavAuth
            returnPath={localizedPath(gamePagePath(slug), locale)}
            className="max-sm:px-3 max-sm:text-[13px] max-[359px]:px-2 max-sm:[&>[aria-hidden]]:hidden"
          />
        </div>
      </div>
    </header>
  )
}
