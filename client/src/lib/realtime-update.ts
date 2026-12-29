import { setRealtimeUpdateNotice } from '@/lib/realtime-update-store'

/**
 * sessionStorage key holding the timestamp (ms) of the last automatic reload
 * this tab performed to chase the server's realtime protocol.
 */
const REALTIME_RELOAD_ATTEMPT_KEY = 'squadzr:realtime:last-reload'

/** An automatic reload is allowed at most once per tab in this window. */
const REALTIME_RELOAD_COOLDOWN_MS = 5 * 60 * 1000

/**
 * True when this tab may still reload automatically for a protocol failure,
 * recording the attempt as a side effect. Unless the attempt can be read and
 * written back, bounded retrying cannot be guaranteed, so the safe answer is
 * no: never reload in a loop when storage is unavailable (private browsing,
 * blocked cookies).
 */
function claimReloadAttempt(now: number): boolean {
  try {
    const stored = sessionStorage.getItem(REALTIME_RELOAD_ATTEMPT_KEY)
    const lastAttempt = stored === null ? null : Number(stored)
    if (
      lastAttempt !== null &&
      (!Number.isFinite(lastAttempt) || now - lastAttempt < REALTIME_RELOAD_COOLDOWN_MS)
    ) {
      return false
    }
    sessionStorage.setItem(REALTIME_RELOAD_ATTEMPT_KEY, String(now))
    return true
  } catch {
    return false
  }
}

let hold: { sessionEnded: boolean } | null = null

/**
 * Reloads after the server closed the socket because the viewer's session ended (signed out in another
 * tab, or expired), so the page stops showing what only a signed-in member may see. The reloaded page
 * opens its socket without that session, so the server never ends it again: no loop is possible. A flow
 * that holds the reload (`holdSessionEndedReload`) is told instead.
 */
export function reloadAfterSessionEnded(): void {
  if (hold) {
    hold.sessionEnded = true
    return
  }
  window.location.reload()
}

/**
 * Keeps this tab from reloading when the server ends its session, for a flow that ends the session
 * itself and leaves the page its own way. The server may close the socket before that flow has read its
 * answer. The returned release says whether the session ended meanwhile.
 */
export function holdSessionEndedReload(): () => boolean {
  const own = { sessionEnded: false }
  hold = own
  return () => {
    if (hold === own) hold = null
    return own.sessionEnded
  }
}

/**
 * Reloads so the client fetches the matching build, at most once per cooldown
 * window per tab. A divergence that repeats inside the window (a server
 * announcing another version persistently, a stale cached page, a repeated bad
 * frame) shows a persistent, accessible notice with a manual reload instead of
 * looping through disconnect/reload cycles.
 */
export function reloadToMatchingBuild(): void {
  if (!claimReloadAttempt(Date.now())) {
    setRealtimeUpdateNotice('manual')
    return
  }

  setRealtimeUpdateNotice('reloading')
  window.location.reload()
}
