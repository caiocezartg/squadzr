import { auditPageFrom } from '../audit/audit-query'

export function catalogRunsQueryKey(page: number) {
  return ['admin', 'catalog-runs', page] as const
}

/** Same contract as the Audit: absent or invalid is page 1. */
export const catalogPageFrom = auditPageFrom
