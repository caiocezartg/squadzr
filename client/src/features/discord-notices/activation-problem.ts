import type { DiscordNoticesStatusDto } from '@squadzr/schemas'
import { ApiClientError } from '@/lib/api'
import { isUnauthorized } from '@/lib/api-contract'

/**
 * Why notices did not turn on. `not_added`: the person cancelled on Discord. `refused`: Discord refused
 * the bot's message. `expired`: Discord did not take the install's code. `wait`: too many tries, with the
 * time to wait. `signed_out`: the session ended. `failed`: anything another try can fix.
 */
export type ActivationProblem =
  | 'not_added'
  | 'refused'
  | 'expired'
  | 'wait'
  | 'signed_out'
  | 'failed'

/**
 * What the switch does next: turn notices on or off, add the bot on Discord first, repeat the activation
 * that failed, or sign in again.
 */
export type NoticesStep = 'activate' | 'install' | 'retry' | 'turn_off' | 'sign_in'

export function activationProblem(error: Error): ActivationProblem {
  if (isUnauthorized(error)) return 'signed_out'
  if (hasCode(error, 'DISCORD_DM_REFUSED')) return 'refused'
  if (hasCode(error, 'INVALID_DISCORD_CODE')) return 'expired'
  return retryWaitMs(error) > 0 ? 'wait' : 'failed'
}

/** How long the server, or Discord through it, asked to wait before another try. */
export function retryWaitMs(error: Error): number {
  return error instanceof ApiClientError ? (error.retryAfterMs ?? 0) : 0
}

/** The server stopped sending notices since the status was read. */
export function isUnavailable(error: Error): boolean {
  return hasCode(error, 'DISCORD_NOTICES_UNAVAILABLE')
}

function hasCode(error: Error, code: string): boolean {
  return error instanceof ApiClientError && error.code === code
}

/**
 * The bot is on the account of a person who turned notices off themselves, so they turn back on directly.
 * Anyone else, and anyone Discord just refused, adds the bot first.
 */
export function nextStep(
  { enabled, disabledReason }: Pick<DiscordNoticesStatusDto, 'enabled' | 'disabledReason'>,
  problem: ActivationProblem | null
): NoticesStep {
  if (problem === 'signed_out') return 'sign_in'
  if (enabled) return 'turn_off'
  if (problem === 'failed' || problem === 'wait') return 'retry'
  if (problem !== null) return 'install'
  return disabledReason === 'user' ? 'activate' : 'install'
}
