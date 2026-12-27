/** localStorage key of a browser whose person answered the Lobby's offer, whatever the answer was. */
const ANSWERED_KEY = 'squadzr:discord-notices:offer-answered'

/** A browser that blocks its storage could not remember an answer, so it counts as answered. */
export function isOfferAnswered(): boolean {
  try {
    return localStorage.getItem(ANSWERED_KEY) !== null
  } catch {
    return true
  }
}

export function rememberOfferAnswer(): void {
  try {
    localStorage.setItem(ANSWERED_KEY, 'true')
  } catch {
    // The offer still leaves this Lobby. A full storage may bring it back in the next one.
  }
}
