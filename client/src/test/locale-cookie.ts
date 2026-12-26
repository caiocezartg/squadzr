import { LOCALE_COOKIE } from '@/i18n/locales'

/** The language cookie as the browser holds it. */
export function readLocaleCookie(): string | undefined {
  const entry = document.cookie.split('; ').find((cookie) => cookie.startsWith(`${LOCALE_COOKIE}=`))
  return entry?.slice(LOCALE_COOKIE.length + 1)
}
