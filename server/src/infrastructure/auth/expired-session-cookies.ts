import type { Auth } from './auth'

/**
 * The `Set-Cookie` values that end a session in the browser. Better Auth's own sign-out writes them, so
 * their names, domain and attributes match the cookies it set. Without a session in the headers it reads
 * and deletes nothing.
 */
export async function expiredSessionCookies(auth: Auth): Promise<string[]> {
  const { headers } = await auth.api.signOut({ headers: new Headers(), returnHeaders: true })
  return headers.getSetCookie()
}
