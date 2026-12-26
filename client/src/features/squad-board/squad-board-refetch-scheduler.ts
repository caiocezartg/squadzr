/**
 * Coalesces refetches from a burst of events: debounced, but served at least once per maximum wait
 * (that clock re-arms only after a refetch), so a continuous stream cannot starve it.
 */

const SQUAD_BOARD_REFETCH_DEBOUNCE_MS = 300

const SQUAD_BOARD_REFETCH_MAX_WAIT_MS = 1_000

export interface BoardRefetchSchedulerOptions {
  refetch: () => void | Promise<void>
}

export interface BoardRefetchScheduler {
  /** Requests a refetch, replacing any refetch already waiting. */
  schedule: () => void
  cancel: () => void
}

export function createSquadBoardRefetchScheduler({
  refetch,
}: BoardRefetchSchedulerOptions): BoardRefetchScheduler {
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let maxWaitTimer: ReturnType<typeof setTimeout> | null = null

  const clearTimers = (): void => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
    if (maxWaitTimer !== null) {
      clearTimeout(maxWaitTimer)
      maxWaitTimer = null
    }
  }

  const runRefetch = (): void => {
    clearTimers()
    void refetch()
  }

  return {
    schedule: () => {
      if (debounceTimer !== null) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(runRefetch, SQUAD_BOARD_REFETCH_DEBOUNCE_MS)
      if (maxWaitTimer === null)
        maxWaitTimer = setTimeout(runRefetch, SQUAD_BOARD_REFETCH_MAX_WAIT_MS)
    },
    cancel: () => {
      clearTimers()
    },
  }
}
