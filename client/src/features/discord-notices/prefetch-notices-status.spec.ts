/** How long the page waits for the status of Discord Notices, and what it writes for the browser. */

import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deferred } from '@/test/deferred'
import { noticesOff } from '@/test/discord-notices-api'
import {
  countHttpCalls,
  httpError,
  httpOk,
  onHttp,
  type MockHttpResponse,
} from '@/test/http-router'
import { fakeSession, signInAsFakeUser } from '@/test/stubs'
import { prefetchNoticesStatus } from './prefetch-notices-status'

vi.mock('@/lib/server/session', () => ({ getRequestSession: async () => fakeSession() }))

const NOTICES = '/api/discord-notices'
const COOKIE = 'better-auth.session_token=abc'

/** Starts the prefetch with the page's reads and the status still running. */
function startPrefetch(cookie = COOKIE) {
  const answer = deferred<MockHttpResponse>()
  onHttp('GET', NOTICES, () => answer.promise)
  const pageReads = deferred<void>()
  const queryClient = new QueryClient()
  let done = false
  const prefetch = prefetchNoticesStatus(queryClient, { cookie }, pageReads.promise)
  void prefetch.then(() => (done = true))

  return {
    answer: answer.resolve,
    settlePageReads: () => pageReads.resolve(),
    isDone: () => done,
    written: () =>
      queryClient
        .getQueryCache()
        .getAll()
        .map(({ queryKey }) => queryKey),
  }
}

/** The page's extra waits that are still running. The API client and the query cache have timers of their own. */
function extraWaitsLeft(): number {
  const cleared = vi.mocked(clearTimeout).mock.calls.map(([timer]) => timer)
  const { calls, results } = vi.mocked(setTimeout).mock
  return results.filter(({ value }, call) => calls[call]![1] === 150 && !cleared.includes(value))
    .length
}

/** Lets `ms` pass, and everything that is ready by then run. */
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.spyOn(globalThis, 'setTimeout')
  vi.spyOn(globalThis, 'clearTimeout')
  signInAsFakeUser()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('prefetchNoticesStatus', () => {
  it('waits for a status that lands just after the page reads, and leaves no timer', async () => {
    const run = startPrefetch()
    run.settlePageReads()
    await pass(149)
    expect(run.isDone()).toBe(false)

    run.answer(httpOk(noticesOff))
    await pass(0)

    expect(run.isDone()).toBe(true)
    expect(run.written()).toEqual([['discord-notices', 'user-1']])
    expect(extraWaitsLeft()).toBe(0)
  })

  it('lets the page go after 150 ms, and never writes what lands later', async () => {
    const run = startPrefetch()
    run.settlePageReads()
    await pass(150)
    expect(run.isDone()).toBe(true)

    run.answer(httpOk(noticesOff))
    await pass(1_000)

    expect(run.written()).toEqual([])
  })

  it('adds no wait to page reads that are slower than the status', async () => {
    const run = startPrefetch()
    run.answer(httpOk(noticesOff))
    await pass(0)
    expect(run.written()).toEqual([['discord-notices', 'user-1']])

    run.settlePageReads()
    await pass(0)

    expect(run.isDone()).toBe(true)
    expect(extraWaitsLeft()).toBe(0)
  })

  it.each([
    ['fails', 500, 1],
    ['finds the session ended', 401, 0],
  ])('stops waiting as soon as the read %s', async (_, status, logged) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const run = startPrefetch()
    run.settlePageReads()
    await pass(10)
    expect(run.isDone()).toBe(false)

    run.answer(httpError(status, { error: 'REFUSED', message: 'refused' }))
    await pass(0)

    expect(run.isDone()).toBe(true)
    expect(run.written()).toEqual([])
    expect(extraWaitsLeft()).toBe(0)
    expect(log).toHaveBeenCalledTimes(logged)
  })

  it('neither reads nor waits for a browser that dismissed the offer', async () => {
    const run = startPrefetch(`${COOKIE}; squadzr-notices-offer=dismissed`)
    await pass(0)

    expect(run.isDone()).toBe(true)
    expect(countHttpCalls('GET', NOTICES)).toBe(0)
  })
})
