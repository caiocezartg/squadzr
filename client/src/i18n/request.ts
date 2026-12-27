import { cookies, headers } from 'next/headers'
import { getRequestConfig } from 'next-intl/server'
import { localeSchema } from '@squadzr/schemas'
import { LOCALE_COOKIE, LOCALE_HEADER, type Locale } from './locales'
import { resolveLocale } from './resolve-locale'

// One message file per locale: a request loads only the file it renders.
const MESSAGES = {
  en: () => import('@/locales/en.json'),
  'pt-BR': () => import('@/locales/pt-BR.json'),
} satisfies Record<Locale, () => Promise<unknown>>

/**
 * The render locale: the one `src/proxy.ts` decided from the path, when the header names a supported
 * locale, else the visitor's choice (cookie, then `Accept-Language`, then English).
 */
async function requestLocale(): Promise<Locale> {
  const headerStore = await headers()
  const decided = localeSchema.safeParse(headerStore.get(LOCALE_HEADER))
  if (decided.success) return decided.data

  const cookieStore = await cookies()
  return resolveLocale({
    cookie: cookieStore.get(LOCALE_COOKIE)?.value,
    acceptLanguage: headerStore.get('accept-language'),
  })
}

export default getRequestConfig(async () => {
  const locale = await requestLocale()
  const { default: messages } = await MESSAGES[locale]()

  // `now` is the request time: relative times on the client start from the same moment as the HTML.
  return { locale, messages, now: new Date() }
})
