import type { Locale } from '@squadzr/schemas'
import { api } from '@/lib/api'
import { NOTICES_PATH } from './notices-contract'

/**
 * Saves the language the viewer's Discord Notices are written in; the server ignores it for a person
 * without notices. The request outlives the page, since a Public Page changes language by opening a new
 * document. A failure is not shown: the page did change language, and the next choice saves again.
 */
export function saveNoticesLocale(locale: Locale): void {
  api
    .put(`${NOTICES_PATH}/locale`, { locale }, undefined, { keepalive: true })
    .catch(() => undefined)
}
