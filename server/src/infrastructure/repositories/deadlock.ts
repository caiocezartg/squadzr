const DEADLOCK_DETECTED = '40P01'

/** True when PostgreSQL aborted the transaction to break a deadlock, or that is the cause of the error. */
export function isDeadlock(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const candidate = error as { code?: unknown; cause?: unknown }
  return candidate.code === DEADLOCK_DETECTED || isDeadlock(candidate.cause)
}
