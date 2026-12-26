import type pg from 'pg'

/** Every concurrent operation of a lock test must finish within this deadline. */
export const COMPLETION_LIMIT_MS = 5_000

export async function withinDeadline<T>(work: Promise<T>, description: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${description} did not finish within ${COMPLETION_LIMIT_MS}ms`)),
          COMPLETION_LIMIT_MS
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * A missing `FOR UPDATE` never parks, so it fails here. The activity snapshot is cached per
 * transaction, hence cleared on every poll. Only sessions parked on a query like one of `queryPatterns` count.
 */
export async function waitForLockedSessions(
  control: pg.Client,
  expected: number,
  queryPatterns: readonly string[] = ['%for update', '%for no key update']
): Promise<void> {
  const deadline = performance.now() + COMPLETION_LIMIT_MS
  while (performance.now() < deadline) {
    await control.query('SELECT pg_stat_clear_snapshot()')
    const { rows } = await control.query<{ waiting: number }>(
      `
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database()
        AND wait_event_type = 'Lock'
        AND query LIKE ANY($1::text[])
    `,
      [queryPatterns]
    )
    if ((rows[0]?.waiting ?? 0) >= expected) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`Not all ${expected} sessions reached the lock barrier`)
}
