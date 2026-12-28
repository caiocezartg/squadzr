import { describe, expect, it } from 'vitest'
import { ApiClientError } from '@/lib/api'
import { activationProblem, nextStep, retryWaitMs } from './activation-problem'

const refusal = (status: number, code: string, retryAfterMs?: number) =>
  new ApiClientError('failed', status, code, retryAfterMs)

describe('activationProblem', () => {
  it.each([
    ['DISCORD_DM_REFUSED', 422, undefined, 'refused'],
    ['INVALID_DISCORD_CODE', 422, undefined, 'expired'],
    ['DISCORD_UNAVAILABLE', 503, undefined, 'failed'],
    ['DISCORD_UNAVAILABLE', 503, 5_000, 'wait'],
    ['RATE_LIMITED', 429, 480_000, 'wait'],
    ['RATE_LIMITED', 429, undefined, 'failed'],
    ['INTERNAL_ERROR', 500, undefined, 'failed'],
    ['UNAUTHORIZED', 401, undefined, 'signed_out'],
  ] as const)('reads %s (%i, wait %s) as %s', (code, status, retryAfterMs, problem) => {
    expect(activationProblem(refusal(status, code, retryAfterMs))).toBe(problem)
  })

  it('reads a network error as a failure worth another try', () => {
    expect(activationProblem(new TypeError('Failed to fetch'))).toBe('failed')
    expect(retryWaitMs(new TypeError('Failed to fetch'))).toBe(0)
  })
})

describe('nextStep', () => {
  it.each([
    [null, null, 'install'],
    ['refused', null, 'install'],
    ['user', null, 'activate'],
    ['user', 'refused', 'install'],
    ['user', 'not_added', 'install'],
    [null, 'expired', 'install'],
    [null, 'failed', 'retry'],
    ['user', 'wait', 'retry'],
    ['user', 'signed_out', 'sign_in'],
  ] as const)('off because of %s, with the problem %s, leads to %s', (reason, problem, step) => {
    expect(nextStep({ enabled: false, disabledReason: reason }, problem)).toBe(step)
  })

  it.each([
    [null, 'turn_off'],
    ['failed', 'turn_off'],
    ['signed_out', 'sign_in'],
  ] as const)('on, with the problem %s, leads to %s', (problem, step) => {
    expect(nextStep({ enabled: true, disabledReason: null }, problem)).toBe(step)
  })
})
