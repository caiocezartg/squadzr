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

export interface TransactionPause {
  /** Resolves once a transaction is parked at the pause, holding every lock it took before it. */
  reached: () => Promise<void>
  release: () => Promise<void>
}

/**
 * Parks every transaction that writes a matching row until `release`, so another operation can be
 * started against the locks it holds. `event` and `when` are the trigger's own SQL, such as
 * `BEFORE DELETE ON "user"` and `OLD.id = '…'`. A test uses at most one pause at a time.
 */
export async function pauseTransactions(
  control: pg.Client,
  event: string,
  when: string
): Promise<TransactionPause> {
  const barrierKey = 263
  await control.query(`
    CREATE OR REPLACE FUNCTION pause_transaction() RETURNS trigger AS $$
    BEGIN
      PERFORM pg_advisory_xact_lock_shared(${barrierKey});
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    CREATE OR REPLACE TRIGGER pause_transaction ${event}
    FOR EACH ROW WHEN (${when}) EXECUTE FUNCTION pause_transaction();
  `)
  await control.query(`SELECT pg_advisory_lock(${barrierKey})`)

  return {
    reached: async () => {
      const deadline = performance.now() + COMPLETION_LIMIT_MS
      while (performance.now() < deadline) {
        const { rows } = await control.query<{ parked: number }>(
          `SELECT count(*)::int AS parked FROM pg_locks
           WHERE locktype = 'advisory' AND objid = $1 AND NOT granted
             AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
          [barrierKey]
        )
        if ((rows[0]?.parked ?? 0) > 0) return
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      throw new Error('No transaction reached the pause')
    },
    release: async () => {
      await control.query(`SELECT pg_advisory_unlock(${barrierKey})`)
    },
  }
}
