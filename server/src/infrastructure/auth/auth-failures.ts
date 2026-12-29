import { AsyncLocalStorage } from 'node:async_hooks'
import type { BetterAuthOptions } from 'better-auth'
import { APIError } from 'better-auth/api'
import type { FastifyBaseLogger } from 'fastify'
import { ZodError } from 'zod'
import { AUTH_FAILURE_LINE } from './auth-failure-line'
import { reportingAdapter, type AuthDatabase } from './reporting-adapter'

/** Better Auth's whole report of a Discord profile request that failed. */
const NO_PROFILE = 'Unable to get user info'

/** Whether something Better Auth caught is a failure, and not the refusal of what a visitor sent. */
function isServerFailure(caught: unknown): boolean {
  if (caught instanceof APIError) return caught.statusCode >= 500
  if (caught instanceof ZodError) return false
  // `state_*` is an expired or foreign OAuth state (Better Auth does not export its `StateError`); 22021
  // is PostgreSQL refusing a NUL byte, which a visitor can put in that state.
  if (caught instanceof Error)
    return !('code' in caught && /^(state_|22021$)/.test(String(caught.code)))
  // Discord's answer to the token request. Any other can follow from the code the visitor sent.
  return (
    isProviderAnswer(caught) &&
    (caught.error === 'invalid_client' ||
      [401, 403, 429].includes(caught.status) ||
      caught.status >= 500)
  )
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

/**
 * PostgreSQL's `detail` repeats the refused row: an email, or Discord's tokens. It goes before anything prints
 * the error, Better Auth's own console logger included.
 */
function dropRowValues(error: unknown): void {
  if (error instanceof Error && 'detail' in error) delete error.detail
}

export interface AuthFailures {
  /** Better Auth's own hooks for what it catches. */
  readonly options: Pick<BetterAuthOptions, 'logger' | 'onAPIError'>
  /** Records what the database refuses during a request, which Better Auth can hide in a redirect. */
  watch(database: AuthDatabase): AuthDatabase
  /** Answers a request with Better Auth, logging at most one error for it. */
  handle(
    request: Request,
    handler: (request: Request) => Promise<Response>,
    log: FastifyBaseLogger
  ): Promise<Response>
}

/**
 * Better Auth catches its own errors, answers with a status or a redirect, and writes to the console: some
 * failures twice, and a visitor's mistakes as errors too. So the errors caught during a request are collected
 * where they happen, and a failure among them becomes one `log.error`. The answer's address is never read: a
 * visitor chooses part of it.
 */
export function createAuthFailures(appLog: FastifyBaseLogger): AuthFailures {
  const requests = new AsyncLocalStorage<unknown[]>()

  function report(message: string, details: readonly unknown[]): void {
    const caught = message === NO_PROFILE ? new Error(message) : details.find(isError)
    const collected = requests.getStore()
    if (caught !== undefined) collected?.push(caught)
    if (collected && isServerFailure(caught)) return
    // Outside a request to Better Auth (a session read) the caller gets the error and logs it.
    appLog.warn(isServerFailure(caught) ? { err: toError(caught) } : {}, `Better Auth: ${message}`)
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
          requests.getStore()?.push(error)
        },
      },
    },
    watch: (database) =>
      reportingAdapter(database, (error) => {
        dropRowValues(error)
        requests.getStore()?.push(error)
      }),
    async handle(request, handler, log) {
      const caught: unknown[] = []
      const response = await requests.run(caught, () => handler(request))
      // The first failure is the root cause; Better Auth wraps it in the next.
      const failure = caught.find(isServerFailure)
      if (failure !== undefined || (response.status >= 500 && caught.length === 0)) {
        log.error(
          {
            ...(failure !== undefined && { err: toError(failure) }),
            method: request.method,
            path: new URL(request.url).pathname,
          },
          AUTH_FAILURE_LINE
        )
      }
      return response
    },
  }
}

function isError(detail: unknown): boolean {
  return detail instanceof Error || isProviderAnswer(detail)
}
