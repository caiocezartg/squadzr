import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createHourlyCap } from './hourly-cap'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('lets the limit out per hour and reports the first drop and the total', () => {
  const report = { firstDrop: vi.fn(), total: vi.fn() }
  const cap = createHourlyCap(2, report)

  expect([cap.allow(), cap.allow(), cap.allow(), cap.allow()]).toEqual([true, true, false, false])
  expect(report.firstDrop).toHaveBeenCalledTimes(1)
  expect(report.total).not.toHaveBeenCalled()

  vi.advanceTimersByTime(60 * 60 * 1000)
  expect(report.total.mock.calls).toEqual([[2]])

  // A new hour starts empty, and one without drops reports nothing.
  expect(cap.allow()).toBe(true)
  cap.end()
  expect(report.firstDrop).toHaveBeenCalledTimes(1)
  expect(report.total).toHaveBeenCalledTimes(1)
})
