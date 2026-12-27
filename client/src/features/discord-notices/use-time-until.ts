import { useEffect, useState } from 'react'

const TICK_MS = 1_000

/** Milliseconds left until `at`, redrawn every second; `0` once it passed, or with no time to wait for. */
export function useTimeUntil(at: number | null): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (at === null) return
    setNow(Date.now())
    const tick = setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= at) clearInterval(tick)
    }, TICK_MS)
    return () => clearInterval(tick)
  }, [at])

  return at === null ? 0 : Math.max(0, at - now)
}
