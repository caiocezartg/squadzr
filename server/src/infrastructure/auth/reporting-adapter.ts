import type { BetterAuthOptions } from 'better-auth'
import type { drizzleAdapter } from 'better-auth/adapters/drizzle'

/** What Better Auth's `database` option takes. */
export type AuthDatabase = ReturnType<typeof drizzleAdapter>

type Adapter = ReturnType<AuthDatabase>
type Transaction = Adapter['transaction']

/** The same adapter, telling `onFailure` about every query that fails before the error goes on. */
export function reportingAdapter(
  database: AuthDatabase,
  onFailure: (error: unknown) => void
): AuthDatabase {
  function reporting<T extends object>(adapter: T): T {
    const wrapped = Object.entries(adapter).map(([name, member]) => {
      if (typeof member !== 'function') return [name, member]
      if (name === 'transaction') {
        const transaction = member as Transaction
        return [name, ((run) => transaction((inner) => run(reporting(inner)))) as Transaction]
      }
      return [
        name,
        async (...args: unknown[]) => {
          try {
            return await member(...args)
          } catch (error) {
            onFailure(error)
            throw error
          }
        },
      ]
    })
    return Object.fromEntries(wrapped) as T
  }

  return (options: BetterAuthOptions) => reporting(database(options))
}
