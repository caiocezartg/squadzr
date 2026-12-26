'use client'

import type { ReactNode } from 'react'
import { PAGE_SIZE } from '@squadzr/schemas'
import { Pagination } from '@/components/ds/pagination'

interface PagedListProps {
  readonly total: number
  readonly page: number
  readonly onPageChange: (page: number) => void
  /** The list from the `sm` width up. */
  readonly table: ReactNode
  /** The same list on a phone. */
  readonly rows: ReactNode
}

/** Both layouts are in the HTML, so the server render fits every width; CSS shows one. */
export function PagedList({ total, page, onPageChange, table, rows }: PagedListProps) {
  return (
    <div className="flex flex-col gap-3.5">
      <div className="hidden min-w-0 overflow-x-auto sm:block">{table}</div>
      <div className="sm:hidden">{rows}</div>
      <Pagination
        page={page}
        pageCount={Math.ceil(total / PAGE_SIZE)}
        onPageChange={onPageChange}
        className="flex-wrap justify-end"
      />
    </div>
  )
}
