import { performance } from 'node:perf_hooks'
import { setImmediate } from 'node:timers/promises'

/**
 * A pause for a long computation to await between its units of work: once
 * `sliceMs` have passed it lets the event loop run its timers and I/O, so
 * requests and the run's heartbeat are served meanwhile.
 */
export function createEventLoopPacer(
  sliceMs: number,
  now: () => number = () => performance.now()
): () => Promise<void> {
  let sliceStartedAt = now()

  return async () => {
    if (now() - sliceStartedAt < sliceMs) return
    await setImmediate()
    sliceStartedAt = now()
  }
}
