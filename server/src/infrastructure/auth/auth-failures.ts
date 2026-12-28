import { AsyncLocalStorage } from 'node:async_hooks'
import type { BetterAuthOptions } from 'better-auth'
import { APIError } from 'better-auth/api'
import type { FastifyBaseLogger } from 'fastify'
import { ZodError } from 'zod'

/** What Better Auth redirects a sign-in to its error page with when the server or Discord failed. */
const FAILURE_REDIRECTS: ReadonlySet<string> = new Set([
  'internal_server_error',
  'oauth_provider_not_found',
  'unable_to_create_session',
  'unable_to_create_user',
  'unable_to_get_user_info',
  'unable_to_link_account',
])

/** Whether something Better Auth caught is a failure, and not the refusal of what a visitor sent. */
function isServerFailure(caught: unknown): boolean {
  if (caught instanceof APIError) return caught.statusCode >= 500
  if (caught instanceof ZodError) return false
  // An expired or foreign OAuth state. Better Auth does not export its `StateError`.
  if (caught instanceof Error) return !('code' in caught && /^state_/.test(String(caught.code)))
  // Discord's answer to the token request: `invalid_grant` is a code that was used, expired or made up.
  return isProviderAnswer(caught) && caught.error !== 'invalid_grant'
}

function isProviderAnswer(caught: unknown): caught is { status: number; error?: unknown } {
  return (
    typeof caught === 'object' &&
    caught !== null &&
    'status' in caught &&
    typeof caught.status === 'number'
  )
}

function toError(caught: unknown): unknown {
  return isProviderAnswer(caught) && !(caught instanceof Error)
    ? new Error(`Discord refused the token request with status ${caught.status}`)
    : caught
}

/** The failure a redirect to the error page names, unless the visitor's own request named it. */
function failureRedirect(request: Request, response: Response): string | undefined {
  const location = response.headers.get('location')
  if (!location || new URL(request.url).searchParams.has('error')) return undefined
  const reason = new URL(location, request.url).searchParams.get('error')
  return reason !== null && FAILURE_REDIRECTS.has(reason) ? reason : undefined
}

export interface AuthFailures {
  /** Better Auth's own hooks for what it catches. */
  readonly options: Pick<BetterAuthOptions, 'logger' | 'onAPIError'>
  /** Answers a request with Better Auth, logging at most one error for it. */
  handle(
    request: Request,
    handler: (request: Request) => Promise<Response>,
    log: FastifyBaseLogger
  ): Promise<Response>
}

/**
 * Better Auth catches its own errors, answers with a status or a redirect, and writes to the console: some
 * failures twice, a visitor's mistakes as errors too, and a few (while it stores the user) through a logger
 * no option replaces. So what it reports is collected per request and the answer is read as well, and a
 * failure becomes one `log.error`. Everything else it reports as an error is a warning.
 */
export function createAuthFailures(appLog: FastifyBaseLogger): AuthFailures {
  const requests = new AsyncLocalStorage<unknown[]>()

  function report(message: string, details: readonly unknown[]): void {
    const failure = details.find(isServerFailure)
    const failures = requests.getStore()
    if (failure !== undefined && failures) {
      failures.push(failure)
      return
    }
    // Outside a request to Better Auth (a session read) the caller gets the error and logs it.
    appLog.warn(failure === undefined ? {} : { err: toError(failure) }, `Better Auth: ${message}`)
  }

  return {
    options: {
      logger: {
        log(level, message: unknown, ...details) {
          const text = typeof message === 'string' ? message : ''
          if (level === 'error') report(text, [message, ...details])
          else appLog[level](`Better Auth: ${text}`)
        },
      },
      onAPIError: {
        onError(error) {
          if (isServerFailure(error)) report('request failed', [error])
        },
      },
    },
    async handle(request, handler, log) {
      const failures: unknown[] = []
      const response = await requests.run(failures, () => handler(request))
      const reason = failureRedirect(request, response)
      if (failures.length > 0 || reason !== undefined || response.status >= 500) {
        // The first one caught is the root cause; Better Auth wraps it in the next.
        const [cause] = failures
        log.error(
          {
            ...(cause !== undefined && { err: toError(cause) }),
            method: request.method,
            path: new URL(request.url).pathname,
            reason,
          },
          'Better Auth failed a request'
        )
      }
      return response
    },
  }
}
