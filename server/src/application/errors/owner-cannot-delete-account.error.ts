import { AppError } from './base.error'

/** The Owner asked to delete their account; nobody else can hold the role, so it stays. */
export class OwnerCannotDeleteAccountError extends AppError {
  readonly statusCode = 422
  readonly code = 'OWNER_CANNOT_DELETE_ACCOUNT'

  constructor() {
    super('The owner cannot delete their account')
  }
}
