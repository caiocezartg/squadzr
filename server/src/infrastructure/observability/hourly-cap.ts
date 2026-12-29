const HOUR_MS = 60 * 60 * 1000

export interface HourlyCapReport {
  /** The first drop of an hour, reported at once. */
  firstDrop(): void
  /** How many were dropped in the hour that ended. */
  total(dropped: number): void
}

export interface HourlyCap {
  /** Whether one more may leave in the current hour. */
  allow(): boolean
  /** Ends the current hour early, reporting its total. */
  end(): void
}

/**
 * Lets `max` out per hour, so a loop cannot use up Sentry's monthly quota. An hour starts with the first one
 * asked for after the previous hour ended.
 */
export function createHourlyCap(max: number, report: HourlyCapReport): HourlyCap {
  let sent = 0
  let dropped = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function end(): void {
    clearTimeout(timer)
    timer = undefined
    const total = dropped
    sent = 0
    dropped = 0
    if (total > 0) report.total(total)
  }

  return {
    allow() {
      if (timer === undefined) {
        timer = setTimeout(end, HOUR_MS)
        timer.unref()
      }
      if (sent < max) {
        sent += 1
        return true
      }
      dropped += 1
      if (dropped === 1) report.firstDrop()
      return false
    },
    end,
  }
}
