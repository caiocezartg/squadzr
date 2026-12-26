'use client'

import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import type { AdminSquadSort, Platform, RoomLanguage } from '@squadzr/schemas'
import {
  pageParam,
  scrollToListTop,
  useSearchDraft,
  useUrlParamsWriter,
} from '../shared/use-list-url'
import { adminSquadsParamsFrom, type AdminSquadsParams } from './squads-query'

type SquadsFilters = Omit<AdminSquadsParams, 'search'> & { readonly search: string }

export interface SquadsSearch extends SquadsFilters {
  /** What the field shows, which reaches the URL once typing pauses. */
  readonly draft: string
  readonly setDraft: (value: string) => void
  /** Empties the field and the URL's search at once. */
  readonly clearSearch: () => void
  /** Keeps one Game, or every Game for an empty id. */
  readonly setGame: (gameId: string) => void
  /** Keeps one platform, or every platform for an empty value. */
  readonly setPlatform: (platform: Platform | '') => void
  /** Keeps one Squad language, or every language for an empty value. */
  readonly setLanguage: (language: RoomLanguage | '') => void
  readonly setSort: (sort: AdminSquadSort) => void
  /** Whether any of the search, Game, platform or language is narrowing the list. */
  readonly filtered: boolean
  /** Drops the search, Game, platform and language together; the sort stays. */
  readonly clearFilters: () => void
  readonly goTo: (page: number) => void
}

/**
 * The list's search, filters, sort and page, held in the URL. The search waits 300ms after typing
 * stops, a new search or filter goes back to the first page, a default value drops its parameter,
 * and other parameters (the open Squad) are kept. A filter replaces the history entry; a page adds
 * one.
 */
export function useSquadsSearch(): SquadsSearch {
  const params = useSearchParams()
  const writeParams = useUrlParamsWriter()
  const { search, gameId, platform, language, sort, page } = adminSquadsParamsFrom({
    q: params.get('q'),
    gameId: params.get('gameId'),
    platform: params.get('platform'),
    language: params.get('language'),
    sort: params.get('sort'),
    page: params.get('page'),
  })

  const write = useCallback(
    (next: SquadsFilters, mode: 'push' | 'replace') =>
      writeParams(
        {
          q: next.search,
          gameId: next.gameId,
          platform: next.platform,
          language: next.language,
          sort: next.sort === 'newest' ? '' : next.sort,
          page: pageParam(next.page),
        },
        mode
      ),
    [writeParams]
  )

  // Any change but a page starts again from the first one.
  const change = useCallback(
    (patch: Partial<SquadsFilters>) =>
      write({ search, gameId, platform, language, sort, page: 1, ...patch }, 'replace'),
    [write, search, gameId, platform, language, sort]
  )

  const changeSearch = useCallback((term: string) => change({ search: term }), [change])
  const [draft, setDraft] = useSearchDraft(search, changeSearch)

  const clearSearch = useCallback(() => {
    setDraft('')
    changeSearch('')
  }, [setDraft, changeSearch])

  const clearFilters = useCallback(() => {
    setDraft('')
    change({ search: '', gameId: '', platform: '', language: '' })
  }, [setDraft, change])

  const goTo = useCallback(
    (next: number) => {
      write({ search, gameId, platform, language, sort, page: next }, 'push')
      scrollToListTop()
    },
    [write, search, gameId, platform, language, sort]
  )

  return {
    search,
    gameId,
    platform,
    language,
    sort,
    page,
    draft,
    setDraft,
    clearSearch,
    setGame: (gameId) => change({ gameId }),
    setPlatform: (platform) => change({ platform }),
    setLanguage: (language) => change({ language }),
    setSort: (sort) => change({ sort }),
    filtered: search !== '' || gameId !== '' || platform !== '' || language !== '',
    clearFilters,
    goTo,
  }
}
