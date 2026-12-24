import { useLocale, useTranslations } from 'next-intl'
import { AppLink } from '@/components/layout/app-link'
import { LanguageToggle } from '@/components/layout/language-toggle'
import { localizedPath } from '@/i18n/public-paths'

/**
 * The plain header of a public page other than the landing: the logo, back to the landing in the
 * same language, and the language switch, which opens the page's twin in the other language.
 */
export function PublicPageHeader() {
  const t = useTranslations('legal.header')
  const locale = useLocale()

  return (
    <header className="shadow-[inset_0_-1px_0_var(--color-line)]">
      <div className="mx-auto flex max-w-310 items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <AppLink
          href={localizedPath('/', locale)}
          aria-label={t('home')}
          className="focus-visible:outline-mint block shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          <img src="/squadzr-logo.svg" alt="" className="block w-26" />
        </AppLink>
        <LanguageToggle fluid={false} bare />
      </div>
    </header>
  )
}
