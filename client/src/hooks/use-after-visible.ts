import { useEffect } from 'react'

/**
 * Calls `onElapsed` once, when the component has been on a visible tab for `ms`. Time in a hidden tab does
 * not count. Pass a stable callback: a new one starts the time again.
 */
export function useAfterVisible(ms: number, onElapsed: () => void): void {
  useEffect(() => {
    let left = ms
    let running: { readonly timer: ReturnType<typeof setTimeout>; readonly since: number } | null =
      null

    function update() {
      if (document.visibilityState === 'visible') {
        running ??= { timer: setTimeout(finish, left), since: performance.now() }
      } else if (running) {
        clearTimeout(running.timer)
        left -= performance.now() - running.since
        running = null
      }
    }
    function stop() {
      document.removeEventListener('visibilitychange', update)
      if (running) clearTimeout(running.timer)
    }
    function finish() {
      stop()
      onElapsed()
    }

    document.addEventListener('visibilitychange', update)
    update()
    return stop
  }, [ms, onElapsed])
}
