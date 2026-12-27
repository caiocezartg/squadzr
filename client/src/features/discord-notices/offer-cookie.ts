/** Cookie of a browser whose person dismissed the Lobby's offer. The server reads it before it renders. */
const DISMISSED_COOKIE = 'squadzr-notices-offer=dismissed'
const MAX_AGE_SECONDS = 60 * 60 * 24 * 365

/** Whether `cookies`, a `Cookie` header or `document.cookie`, says the offer was dismissed. */
export function isOfferDismissed(cookies: string | null): boolean {
  return cookies?.split(';').some((cookie) => cookie.trim() === DISMISSED_COOKIE) ?? false
}

export function writeOfferDismissed(): void {
  document.cookie = `${DISMISSED_COOKIE}; path=/; max-age=${MAX_AGE_SECONDS}; samesite=lax`
}
