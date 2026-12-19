import type { Locale } from './locales'
import { localizedPath, publicPageOf, splitLocalePrefix } from './public-paths'
import { resolveLocale, type LocaleInputs } from './resolve-locale'

export interface LocaleRequest extends LocaleInputs {
  readonly pathname: string
  /** The query string with its `?`, or an empty string. */
  readonly search: string
}

export type LocaleDecision =
  | { readonly kind: 'render'; readonly locale: Locale }
  | { readonly kind: 'redirect'; readonly location: string }

/**
 * The language a request renders in, or the twin URL it is sent to instead.
 *
 * - A path under `/pt-br` renders `pt-BR`, whatever the cookie or `Accept-Language` say.
 * - An unprefixed public page renders English, unless the visitor's choice (the cookie, then
 *   `Accept-Language`, as `resolveLocale` reads them) is another language: then it is sent to the
 *   page's twin in that language, query string kept. A request with neither, as Googlebot crawls,
 *   gets English.
 * - Any other path (the app: `/squads`, the Lobby, `/admin`) renders in the visitor's choice and is
 *   never sent elsewhere.
 */
export function decideLocale(request: LocaleRequest): LocaleDecision {
  const prefix = splitLocalePrefix(request.pathname).locale
  if (prefix) return { kind: 'render', locale: prefix }

  const chosen = resolveLocale(request)
  const page = publicPageOf(request.pathname)
  if (!page) return { kind: 'render', locale: chosen }
  if (chosen === page.locale) return { kind: 'render', locale: page.locale }

  return { kind: 'redirect', location: `${localizedPath(page.path, chosen)}${request.search}` }
}
