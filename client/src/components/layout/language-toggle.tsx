'use client'

import { useLocale, useTranslations } from 'next-intl'
import { usePathname, useRouter } from 'next/navigation'
import { Segmented } from '@/components/ds/segmented'
import { saveNoticesLocale } from '@/features/discord-notices'
import { useSession } from '@/hooks/use-session'
import { writeLocaleCookie } from '@/i18n/locale-cookie'
import type { Locale } from '@/i18n/locales'
import { localizedPath, publicPageOf } from '@/i18n/public-paths'
import { loadDocument } from '@/lib/load-document'

const LANGUAGE_OPTIONS = [
  { value: 'pt-BR', label: 'PT' },
  { value: 'en', label: 'EN' },
] as const satisfies readonly { value: Locale; label: string }[]

interface LanguageToggleProps {
  /** Stretches the switch to its container, as the sidebar wants; the landing nav keeps it compact. */
  readonly fluid?: boolean
  /** Drops the switch's ground, so only the pressed language's mint marks it, as the landing nav wants. */
  readonly bare?: boolean
}

/**
 * The language switch. It writes the locale cookie, so the choice sticks for the app and for the root
 * redirect. On a public page it then opens the page's twin URL in the chosen language, query and hash
 * kept; in the app it refreshes the route, which the server renders again in the new language. A
 * signed-in viewer's Discord Notices follow the choice.
 */
export function LanguageToggle({ fluid = true, bare = false }: LanguageToggleProps) {
  const t = useTranslations()
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const session = useSession()

  const switchTo = (next: Locale) => {
    if (locale === next) return
    writeLocaleCookie(next)
    if (session) saveNoticesLocale(next)

    const page = publicPageOf(pathname)
    if (page) {
      // A new document, so the root layout renders `<html lang>` and the messages in the new language.
      loadDocument(
        `${localizedPath(page.path, next)}${window.location.search}${window.location.hash}`
      )
      return
    }
    // The refresh re-renders the root layout, which reads the new cookie and sends its messages.
    router.refresh()
  }

  return (
    <Segmented
      size="sm"
      fluid={fluid}
      className={bare ? 'bg-transparent p-0' : undefined}
      label={t('common.language')}
      options={LANGUAGE_OPTIONS}
      value={locale}
      onChange={switchTo}
    />
  )
}
