import { AppError } from './base.error'

/** The session belongs to someone other than the person the request was confirmed for. */
export class AccountChangedError extends AppError {
  readonly statusCode = 409
  readonly code = 'ACCOUNT_CHANGED'

  constructor() {
    super('Another account is signed in')
  }
}
