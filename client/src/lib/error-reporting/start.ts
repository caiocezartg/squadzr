import { whenIdle } from '@/lib/when-idle'
import { setErrorReporter, type ErrorReporter } from './reporter'
import type { SentryOptions, SendError } from './sentry'

/**
 * Reports uncaught errors, unhandled rejections and what the error boundaries catch. The SDK is a chunk of its
 * own, fetched when the browser is idle or at the first error, so it never delays a page. Returns the function
 * that stops reporting.
 */
export function startErrorReporting(options: SentryOptions): () => void {
  let sender: Promise<SendError> | undefined
  const loadSender = () =>
    (sender ??= import('./sentry').then((sentry) => sentry.createSender(options)))

  const report: ErrorReporter = (error, source) => {
    const { pathname } = window.location
    loadSender().then(
      (send) => send({ error, source, pathname }),
      // The chunk did not load; the next error asks for it again.
      () => (sender = undefined)
    )
  }

  const onError = (event: ErrorEvent) => {
    // Without an error there is nothing to read: a foreign script's "Script error." or a browser notice.
    if (event.error != null) report(event.error, 'onerror')
  }
  const onRejection = (event: PromiseRejectionEvent) => report(event.reason, 'onunhandledrejection')

  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  setErrorReporter(report)
  const cancelIdle = whenIdle(() => void loadSender().catch(() => (sender = undefined)))

  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
    setErrorReporter(undefined)
    cancelIdle()
  }
}
