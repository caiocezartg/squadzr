/** How an error reached us: nobody caught it, or a boundary did and showed its fallback. */
export type ErrorSource = 'onerror' | 'onunhandledrejection' | 'boundary'

export type ErrorReporter = (error: unknown, source: ErrorSource) => void

let reporter: ErrorReporter | undefined

/** Set while the browser reports errors; unset on the server and without a DSN. */
export function setErrorReporter(next: ErrorReporter | undefined): void {
  reporter = next
}

/** Reports an error that an error boundary caught, which React never gives to the window. */
export function reportCaughtError(error: unknown): void {
  reporter?.(error, 'boundary')
}
