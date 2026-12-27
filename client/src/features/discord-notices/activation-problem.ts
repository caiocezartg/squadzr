import type { DiscordNoticesDisabledReason } from '@squadzr/schemas'
import { ApiClientError } from '@/lib/api'

/**
 * Why notices did not turn on. `not_added`: the person cancelled on Discord. `refused`: Discord refused
 * the bot's message. `expired`: Discord did not take the install's code. `wait`: too many tries, with the
 * time to wait. `failed`: anything another try can fix.
 */
export type ActivationProblem = 'not_added' | 'refused' | 'expired' | 'wait' | 'failed'

/** What the button does: turn notices on, add the bot on Discord first, or repeat the failed call. */
export type ActivationStep = 'activate' | 'install' | 'retry'

export function activationProblem(error: Error): ActivationProblem {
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
  disabledReason: DiscordNoticesDisabledReason | null,
  problem: ActivationProblem | null
): ActivationStep {
  if (problem === 'failed' || problem === 'wait') return 'retry'
  if (problem !== null) return 'install'
  return disabledReason === 'user' ? 'activate' : 'install'
}
