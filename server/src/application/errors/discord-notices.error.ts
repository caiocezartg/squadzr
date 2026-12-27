import { AppError } from './base.error'

/** This server sends no Discord Notices, or the person has no Discord account to send them to. */
export class DiscordNoticesUnavailableError extends AppError {
  readonly statusCode = 503
  readonly code = 'DISCORD_NOTICES_UNAVAILABLE'

  constructor() {
    super('Discord notices are not available')
  }
}

/** Discord refused the confirmation message: the bot is not on the account, or cannot message it. */
export class DiscordDmRefusedError extends AppError {
  readonly statusCode = 422
  readonly code = 'DISCORD_DM_REFUSED'

  constructor() {
    super('Discord refused the message: add the bot to your account and allow its direct messages')
  }
}

/** Discord refused the code of an install: made up, expired or already used. */
export class InvalidDiscordCodeError extends AppError {
  readonly statusCode = 422
  readonly code = 'INVALID_DISCORD_CODE'

  constructor() {
    super('Discord did not accept the code of this install, add the bot again')
  }
}
