import { loadDocument } from '@/lib/load-document'

/** sessionStorage key of the `state` sent to Discord: one per tab, spent by the first return. */
const INSTALL_STATE_KEY = 'squadzr:discord-notices:install-state'

/** Everything Discord adds to the redirect address. */
const RETURN_PARAMETERS = ['code', 'state', 'iss', 'error', 'error_description'] as const

/**
 * What a visit to `/settings` brought from Discord. `ignored` is a return this tab did not ask for (a
 * pasted link, or one already used), which must change nothing.
 */
export type InstallReturn =
  | { readonly kind: 'installed'; readonly code: string }
  | { readonly kind: 'not_added' }
  | { readonly kind: 'ignored' }

/**
 * Leaves for Discord's page that adds the bot, with a `state` only this tab knows. `false` means the page
 * stays: there is no such page, or the browser does not keep the state, so the return could not be trusted.
 */
export function openDiscordInstall(installUrl: string | null): boolean {
  if (!installUrl) return false

  const state = crypto.randomUUID()
  try {
    sessionStorage.setItem(INSTALL_STATE_KEY, state)
  } catch {
    return false
  }

  const url = new URL(installUrl)
  url.searchParams.set('state', state)
  loadDocument(url.href)
  return true
}

/**
 * Reads the return from Discord off the URL, once: the parameters leave the address bar and the history
 * entry, and the stored state is spent, before the caller acts on it. `null` means there is no return.
 */
export function takeInstallReturn(): InstallReturn | null {
  const url = new URL(window.location.href)
  const { searchParams } = url
  const code = searchParams.get('code')
  const state = searchParams.get('state')
  const cancelled = searchParams.has('error')
  if (code === null && state === null && !cancelled) return null

  for (const parameter of RETURN_PARAMETERS) searchParams.delete(parameter)
  // The entry keeps the state the router stored on it, or Back could not restore this page.
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)

  const expected = takeInstallState()
  if (!expected || state !== expected) return { kind: 'ignored' }
  return code && !cancelled ? { kind: 'installed', code } : { kind: 'not_added' }
}

function takeInstallState(): string | null {
  try {
    const state = sessionStorage.getItem(INSTALL_STATE_KEY)
    sessionStorage.removeItem(INSTALL_STATE_KEY)
    return state
  } catch {
    return null
  }
}
