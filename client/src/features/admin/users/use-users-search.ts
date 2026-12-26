'use client'

import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  pageParam,
  scrollToListTop,
  useSearchDraft,
  useUrlParamsWriter,
} from '../shared/use-list-url'
import { adminUsersParamsFrom } from './users-query'

export interface UsersSearch {
  /** The search and page the URL holds, which the list reads. */
  readonly search: string
  readonly page: number
  /** What the field shows, which reaches the URL once typing pauses. */
  readonly draft: string
  readonly setDraft: (value: string) => void
  /** Empties the field and the URL's search at once. */
  readonly clear: () => void
  readonly goTo: (page: number) => void
}

/** URL state; a search replaces the history entry, a page pushes one. */
export function useUsersSearch(): UsersSearch {
  const params = useSearchParams()
  const writeParams = useUrlParamsWriter()
  const { search, page } = adminUsersParamsFrom({ q: params.get('q'), page: params.get('page') })

  // A new search starts again from the first page.
  const changeSearch = useCallback(
    (term: string) => writeParams({ q: term, page: '' }, 'replace'),
    [writeParams]
  )
  const [draft, setDraft] = useSearchDraft(search, changeSearch)

  const clear = useCallback(() => {
    setDraft('')
    changeSearch('')
  }, [setDraft, changeSearch])

  const goTo = useCallback(
    (next: number) => {
      writeParams({ q: search, page: pageParam(next) }, 'push')
      scrollToListTop()
    },
    [search, writeParams]
  )

  return { search, page, draft, setDraft, clear, goTo }
}
