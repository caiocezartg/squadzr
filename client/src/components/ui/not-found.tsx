import { useLocale, useTranslations } from 'next-intl'
import { ArrowLeftIcon } from '@/components/icons/sign-icons'
import { SquadsIcon } from '@/components/icons/squad-icons'
import { Button } from '@/components/ds/button'
import { NoticeScreen } from '@/components/ds/notice-screen'
import { AppLink } from '@/components/layout/app-link'
import { localizedPath } from '@/i18n/public-paths'

/**
 * The App Router's not-found content. It has no motion, so it is visible in the server HTML as is. The
 * logo floats over the screen, so the content centres in the whole viewport. Its ways home lead to the
 * landing in the page's language.
 */
export function NotFound() {
  const t = useTranslations()
  const landing = localizedPath('/', useLocale())

  return (
    <>
      <header className="absolute top-0 left-0 z-10 px-4 pt-6 sm:px-8">
        <AppLink
          href={landing}
          aria-label={t('ds.shell.home')}
          className="focus-visible:outline-mint block w-fit focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          <img src="/squadzr-logo.svg" alt="" className="block w-26" />
        </AppLink>
      </header>
      <NoticeScreen
        mark={
          <span aria-hidden="true" className="type-display text-text block">
            404
          </span>
        }
        title={t('notFound.title')}
        description={t('notFound.description')}
        className="min-h-dvh"
      >
        <Button href={landing} full icon={<ArrowLeftIcon />} className="sm:w-auto">
          {t('notFound.backToHome')}
        </Button>
        <Button href="/squads" variant="secondary" full icon={<SquadsIcon />} className="sm:w-auto">
          {t('notFound.exploreSquads')}
        </Button>
      </NoticeScreen>
    </>
  )
}
