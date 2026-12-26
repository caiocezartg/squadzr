'use client'

import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import type { AdminGameSort, AdminGameStatus } from '@squadzr/schemas'
import { DEFAULT_GAME_SORT, DEFAULT_GAME_STATUS } from '@/lib/admin-games-path'
import {
  pageParam,
  scrollToListTop,
  useSearchDraft,
  useUrlParamsWriter,
} from '../../shared/use-list-url'
import { adminGamesParamsOf, type AdminGamesParams } from './games-query'

export interface GamesSearch extends AdminGamesParams {
  /** What the field shows, which reaches the URL once typing pauses. */
  readonly draft: string
  readonly setDraft: (value: string) => void
  /** Empties the field and the URL's search at once. */
  readonly clearSearch: () => void
  readonly setStatus: (status: AdminGameStatus) => void
  readonly setSort: (sort: AdminGameSort) => void
  /** Whether the search or the status is narrowing the list. */
  readonly filtered: boolean
  /** Drops the search and the status together; the sort stays. */
  readonly clearFilters: () => void
  readonly goTo: (page: number) => void
}

/**
 * The Games list's search, status, sort and page, held in the URL as `?q=&status=&sort=&page=`. The
 * field starts from the URL and writes to it 300ms after typing stops; a new search, status or sort
 * goes back to the first page, and a default value (empty, `all`, `popularity`) drops its parameter.
 * A filter replaces the history entry, a page is a new one.
 */
export function useGamesSearch(): GamesSearch {
  const params = useSearchParams()
  const writeParams = useUrlParamsWriter()
  const { search, status, sort, page } = adminGamesParamsOf(params)

  const write = useCallback(
    (next: AdminGamesParams, mode: 'push' | 'replace') =>
      writeParams(
        {
          q: next.search,
          status: next.status === DEFAULT_GAME_STATUS ? '' : next.status,
          sort: next.sort === DEFAULT_GAME_SORT ? '' : next.sort,
          page: pageParam(next.page),
        },
        mode
      ),
    [writeParams]
  )

  // Any change but a page starts again from the first one.
  const change = useCallback(
    (patch: Partial<AdminGamesParams>) =>
      write({ search, status, sort, page: 1, ...patch }, 'replace'),
    [write, search, status, sort]
  )

  const changeSearch = useCallback((term: string) => change({ search: term }), [change])
  const [draft, setDraft] = useSearchDraft(search, changeSearch)

  const clearSearch = useCallback(() => {
    setDraft('')
    changeSearch('')
  }, [setDraft, changeSearch])

  const clearFilters = useCallback(() => {
    setDraft('')
    change({ search: '', status: DEFAULT_GAME_STATUS })
  }, [setDraft, change])

  const goTo = useCallback(
    (next: number) => {
      write({ search, status, sort, page: next }, 'push')
      scrollToListTop()
    },
    [write, search, status, sort]
  )

  return {
    search,
    status,
    sort,
    page,
    draft,
    setDraft,
    clearSearch,
    setStatus: (next) => change({ status: next }),
    setSort: (next) => change({ sort: next }),
    filtered: search !== '' || status !== DEFAULT_GAME_STATUS,
    clearFilters,
    goTo,
  }
}
