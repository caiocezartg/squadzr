import 'server-only'
import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { describeError } from '@/lib/safe-error'

/**
 * Reads one query in the request's query client and settles when the read has. It never rejects: a
 * failed read is logged and left out of the state the page hands to the browser, which reads it again.
 */
export function prefetchLogged(
  queryClient: QueryClient,
  queryKey: QueryKey,
  what: string,
  load: () => Promise<unknown>
): Promise<void> {
  return queryClient.prefetchQuery({
    queryKey,
    queryFn: async () => {
      try {
        return await load()
      } catch (error) {
        console.error(`${what} read failed; the browser reads it instead:`, describeError(error))
        throw error
      }
    },
    retry: false,
  })
}
