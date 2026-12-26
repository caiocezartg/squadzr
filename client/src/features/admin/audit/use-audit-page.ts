'use client'

import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { pageParam, scrollToListTop, useUrlParamsWriter } from '../shared/use-list-url'
import { auditPageFrom } from './audit-query'

/**
 * The audit page the URL holds as `?page=`, and the command that moves to another one. Each move is a
 * history entry, so Back returns to the page before.
 */
export function useAuditPage(): readonly [number, (page: number) => void] {
  const page = auditPageFrom(useSearchParams().get('page'))
  const writeParams = useUrlParamsWriter()

  const goTo = useCallback(
    (next: number) => {
      writeParams({ page: pageParam(next) }, 'push')
      scrollToListTop()
    },
    [writeParams]
  )

  return [page, goTo] as const
}
