import { AppError } from './base.error'

/** A caller asked more often than the route allows; they can ask again once their window passes. */
export class RateLimitedError extends AppError {
  readonly statusCode = 429
  readonly code = 'RATE_LIMITED'

  /** `retryAfterMs` is what is left of the window, when the limiter that refused says so. */
  constructor(readonly retryAfterMs?: number) {
    super('Too many requests. Try again shortly.')
  }
}
