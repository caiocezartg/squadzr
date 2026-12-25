import type { Clock } from '@domain/services/clock.interface'

/** Mutable clock for deterministic integration tests; every read returns a copy. */
export class FakeClock implements Clock {
  private current: Date

  constructor(instant: Date) {
    this.current = new Date(instant)
  }

  now(): Date {
    return new Date(this.current)
  }

  set(instant: Date): void {
    this.current = new Date(instant)
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms)
  }
}

/** Advances 1 ms per read, so an instant read before a lock shows up as stale. */
export class TickingClock implements Clock {
  private calls = 0

  constructor(private readonly base: Date) {}

  now(): Date {
    this.calls += 1
    return new Date(this.base.getTime() + this.calls)
  }
}
