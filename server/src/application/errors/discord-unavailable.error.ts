import { AppError } from './base.error'

/** Discord could not be asked (rate limiting, slow or down), so what depends on its answer cannot happen now. */
export class DiscordUnavailableError extends AppError {
  readonly statusCode = 503
  readonly code = 'DISCORD_UNAVAILABLE'

  /** `retryAfterMs` is how long Discord asked to wait, when it said so. */
  constructor(readonly retryAfterMs?: number) {
    super('Discord could not be reached, try again in a few seconds')
  }
}
