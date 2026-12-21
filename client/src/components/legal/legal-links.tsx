'use client'

import { useLocale, useTranslations } from 'next-intl'
import { localizedPath } from '@/i18n/public-paths'
import { AppLink } from '@/components/layout/app-link'
import { LEGAL_PATHS } from './legal'

/**
 * The links to the Privacy Policy and the Terms of Use in the current language, styled by the place
 * that shows them.
 */
export function LegalLinks({
  linkClassName,
  onNavigate,
}: {
  readonly linkClassName: string
  /** Called when a link is followed, so a drawer can close. */
  readonly onNavigate?: () => void
}) {
  const t = useTranslations('legal.links')
  const locale = useLocale()

  return (
    <>
      <AppLink
        href={localizedPath(LEGAL_PATHS.privacy, locale)}
        className={linkClassName}
        onClick={onNavigate}
      >
        {t('privacy')}
      </AppLink>
      <AppLink
        href={localizedPath(LEGAL_PATHS.terms, locale)}
        className={linkClassName}
        onClick={onNavigate}
      >
        {t('terms')}
      </AppLink>
    </>
  )
}
