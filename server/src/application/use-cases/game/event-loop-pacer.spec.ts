import { describe, expect, it } from 'vitest'
import { createEventLoopPacer } from './event-loop-pacer'

/** A clock the test moves, so a slice ends exactly when it says. */
function manualClock() {
  let time = 1_000
  return {
    now: () => time,
    advance: (ms: number) => {
      time += ms
    },
  }
}

/** Whether work already queued on the event loop ran before `pause` resolved. */
async function yielded(pause: () => Promise<void>): Promise<boolean> {
  let ran = false
  setImmediate(() => {
    ran = true
  })
  await pause()
  return ran
}

describe('createEventLoopPacer', () => {
  it('carries on while the slice has time left', async () => {
    const clock = manualClock()
    const pause = createEventLoopPacer(25, clock.now)
    clock.advance(24)

    expect(await yielded(pause)).toBe(false)
  })

  it('yields once the slice is used up', async () => {
    const clock = manualClock()
    const pause = createEventLoopPacer(25, clock.now)
    clock.advance(25)

    expect(await yielded(pause)).toBe(true)
  })

  it('starts a new slice after yielding', async () => {
    const clock = manualClock()
    const pause = createEventLoopPacer(25, clock.now)
    clock.advance(40)
    await pause()
    clock.advance(24)

    expect(await yielded(pause)).toBe(false)
    clock.advance(1)
    expect(await yielded(pause)).toBe(true)
  })
})
