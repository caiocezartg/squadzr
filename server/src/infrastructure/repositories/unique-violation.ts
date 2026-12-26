const UNIQUE_VIOLATION = '23505'

/**
 * True when a Postgres error, or the error it is the cause of, is a unique index refusing a row: any
 * index, or only the one named.
 */
export function isUniqueViolation(error: unknown, index?: string): boolean {
  if (typeof error !== 'object' || error === null) return false
  const candidate = error as {
    code?: string
    constraint_name?: string
    constraint?: string
    cause?: unknown
  }
  const named = index === undefined || (candidate.constraint_name ?? candidate.constraint) === index
  return (candidate.code === UNIQUE_VIOLATION && named) || isUniqueViolation(candidate.cause, index)
}
