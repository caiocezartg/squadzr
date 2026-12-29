import { BrowserClient, defaultStackParser, makeFetchTransport, Scope } from '@sentry/browser'
import type { ErrorSource } from './reporter'
import { isExtensionError, scrubEvent } from './scrubbing'

const MAX_EVENTS_PER_PAGE_LOAD = 10

export interface SentryOptions {
  readonly dsn: string
  /** The commit the site was built from. */
  readonly release: string | undefined
}

export interface CaughtError {
  readonly error: unknown
  readonly source: ErrorSource
  /** Where the visitor was when it happened. */
  readonly pathname: string
}

export type SendError = (caught: CaughtError) => void

/**
 * A client of its own instead of `Sentry.init`: no integration runs, so nothing wraps `fetch`, the console or
 * the DOM, no breadcrumb, trace or replay exists, and no header is added to a request.
 */
export function createSender({ dsn, release }: SentryOptions): SendError {
  let sent = 0

  const client = new BrowserClient({
    dsn,
    release,
    environment: process.env.NODE_ENV,
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    integrations: [],
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    maxBreadcrumbs: 0,
    sendClientReports: false,
    beforeSend(event, hint) {
      if (isExtensionError(event) || sent >= MAX_EVENTS_PER_PAGE_LOAD) return null
      sent += 1
      return scrubEvent(event, hint)
    },
  })
  const scope = new Scope()
  scope.setClient(client)
  client.init()

  return ({ error, source, pathname }) => {
    scope.captureException(error, {
      mechanism: { type: source, handled: source === 'boundary' },
      data: { pathname },
    })
  }
}
