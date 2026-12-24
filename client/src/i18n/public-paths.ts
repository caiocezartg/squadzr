import { gameSlugParamSchema } from '@squadzr/schemas'
import type { Locale } from './locales'

/**
 * The fixed public pages, by their English path. Each one has one URL per language: English at this
 * path, Portuguese under `/pt-br`. The Game Pages (`/games/<slug>`) follow the same rule but come from
 * the catalog, so they are not listed here. The app (`/squads`, the Lobby, `/admin`) is not a public
 * page: it keeps one URL and reads the language from the cookie.
 */
export const PUBLIC_PAGE_PATHS = ['/', '/privacy', '/terms', '/about'] as const

/** A Game Page's English path. Build it with `gamePagePath`, which only a contract slug reaches. */
export type GamePagePath = `/games/${string}`

/** A public page's English path: a fixed page or a Game Page. */
export type PublicPagePath = (typeof PUBLIC_PAGE_PATHS)[number] | GamePagePath

const GAME_PAGE_PREFIX = '/games/'

/**
 * Whether a Game's slug can name a Game Page: it passes the API's slug contract as it is. The contract
 * trims its input, so a slug the trim would change (`" valorant "`) is refused rather than given a
 * second URL; so is one the contract refuses outright, such as IGDB's `warioware-inc-dot-mega-microgame$`.
 */
export function isGamePageSlug(slug: string): boolean {
  const parsed = gameSlugParamSchema.safeParse({ slug })
  return parsed.success && parsed.data.slug === slug
}

/** The Game Page of a slug that passed `isGamePageSlug`: `/games/valorant`. */
export function gamePagePath(slug: string): GamePagePath {
  return `${GAME_PAGE_PREFIX}${slug}`
}

/** The path prefix of each language. English has none; `pt-br` is lowercase in URLs. */
const LOCALE_PREFIXES = {
  en: '',
  'pt-BR': '/pt-br',
} as const satisfies Record<Locale, string>

const PORTUGUESE_PREFIX = LOCALE_PREFIXES['pt-BR']

/** A path's language prefix, read from the path alone. */
export interface LocalePath {
  /** `pt-BR` under `/pt-br`, `undefined` for a path with no prefix. */
  readonly locale: Locale | undefined
  /** The path without its prefix: `/pt-br/terms` reads `/terms`, `/pt-br` reads `/`. */
  readonly path: string
}

/** Splits `/pt-br` off a path. `/pt-brx` and `/PT-BR` carry no prefix. */
export function splitLocalePrefix(pathname: string): LocalePath {
  if (pathname === PORTUGUESE_PREFIX) return { locale: 'pt-BR', path: '/' }
  if (pathname.startsWith(`${PORTUGUESE_PREFIX}/`)) {
    return { locale: 'pt-BR', path: pathname.slice(PORTUGUESE_PREFIX.length) }
  }
  return { locale: undefined, path: pathname }
}

function isGamePagePath(path: string): path is GamePagePath {
  return path.startsWith(GAME_PAGE_PREFIX) && isGamePageSlug(path.slice(GAME_PAGE_PREFIX.length))
}

function isPublicPagePath(path: string): path is PublicPagePath {
  return (PUBLIC_PAGE_PATHS as readonly string[]).includes(path) || isGamePagePath(path)
}

/** The public page a URL path shows, with the language its prefix names; `null` off the public pages. */
export function publicPageOf(
  pathname: string
): { readonly path: PublicPagePath; readonly locale: Locale } | null {
  const { locale, path } = splitLocalePrefix(pathname)
  return isPublicPagePath(path) ? { path, locale: locale ?? 'en' } : null
}

/** A public page's URL path in `locale`: `/terms` reads `/pt-br/terms` in `pt-BR`, `/` reads `/pt-br`. */
export function localizedPath(path: PublicPagePath, locale: Locale): string {
  const prefix = LOCALE_PREFIXES[locale]
  if (prefix === '') return path
  return path === '/' ? prefix : `${prefix}${path}`
}
