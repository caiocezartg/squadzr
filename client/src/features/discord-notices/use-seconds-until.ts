import { useCallback, useSyncExternalStore } from 'react'

const TICK_MS = 1_000

/** Whole seconds left until `at`, rounded up and kept current; `0` once it passed, or with no `at`. */
export function useSecondsUntil(at: number | null): number {
  const subscribe = useCallback(
    (onTick: () => void) => {
      if (at === null) return () => undefined
      const tick = setInterval(() => {
        onTick()
        if (Date.now() >= at) clearInterval(tick)
      }, TICK_MS)
      return () => clearInterval(tick)
    },
    [at]
  )

  return useSyncExternalStore(
    subscribe,
    () => (at === null ? 0 : Math.max(0, Math.ceil((at - Date.now()) / 1_000))),
    () => 0
  )
}
