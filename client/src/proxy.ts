import { NextResponse, type NextRequest } from 'next/server'
import { decideLocale } from '@/i18n/decide-locale'
import { LOCALE_COOKIE, LOCALE_HEADER } from '@/i18n/locales'

/** The redirect follows both, so a cache keeps a separate answer for each cookie and language. */
const REDIRECT_VARY = 'Cookie, Accept-Language'

/**
 * Picks each page request's language. An unprefixed public page whose visitor prefers Portuguese is
 * sent to its `/pt-br` twin with a 307; every other request renders, and its language reaches
 * `src/i18n/request.ts` in the locale header.
 */
export function proxy(request: NextRequest): NextResponse {
  const decision = decideLocale({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    cookie: request.cookies.get(LOCALE_COOKIE)?.value,
    acceptLanguage: request.headers.get('accept-language'),
  })

  if (decision.kind === 'redirect') {
    const response = NextResponse.redirect(new URL(decision.location, request.url), 307)
    response.headers.set('Vary', REDIRECT_VARY)
    return response
  }

  const headers = new Headers(request.headers)
  headers.set(LOCALE_HEADER, decision.locale)
  return NextResponse.next({ request: { headers } })
}

export const config = {
  // Pages only: not the API, not Next's own files, and not a path with a file extension (static files
  // and the metadata files: /robots.txt, /sitemap.xml, the icons and the manifest).
  matcher: ['/((?!api(?:/|$)|_next/|.*\\.[^/]+$).*)'],
}
