import { z } from 'zod'

/** The languages the app ships messages for. */
export const localeSchema = z.enum(['en', 'pt-BR'])

export type Locale = z.infer<typeof localeSchema>

/** A request with no usable choice and no supported language reads English. */
export const DEFAULT_LOCALE: Locale = 'en'

/** Holds the chosen language: the language toggle writes it and the server reads it. */
export const LOCALE_COOKIE = 'NEXT_LOCALE'

/**
 * Carries the render locale from `src/proxy.ts` to `src/i18n/request.ts`. The proxy sets it on every
 * page request it handles, replacing any value the client sent.
 */
export const LOCALE_HEADER = 'x-squadzr-locale'
