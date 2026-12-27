import { useCallback, useMemo } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { useDebouncedUrlText } from '@/hooks/use-debounced-url-text'
import {
  activeFilterCount,
  catalogSearchQuery,
  parseCatalogSearch,
  searchTerm,
  type CatalogSearch,
} from './catalog-search'

const NO_FILTERS = {
  genre: undefined,
  platform: undefined,
  size: undefined,
  onlyOpen: false,
} satisfies Partial<CatalogSearch>

export interface CatalogFilters {
  /** What the URL holds. */
  readonly state: CatalogSearch
  /** How many filters are active; the search is not one. */
  readonly activeCount: number
  /** The search field's text, ahead of the URL while the player types. */
  readonly localSearch: string
  readonly setLocalSearch: (search: string) => void
  /** Changes filters or the order, and goes back to page 1. */
  readonly change: (updates: Partial<Omit<CatalogSearch, 'search' | 'page'>>) => void
  readonly setPage: (page: number) => void
  /** Drops the filters and keeps the search and the order. */
  readonly clearFilters: () => void
  /** Drops the search too. */
  readonly clearAll: () => void
}

/**
 * The Games page's state, held by the URL. A write replaces the history entry through
 * `window.history`, which the App Router follows without a request to the server.
 */
export function useCatalogFilters(): CatalogFilters {
  const pathname = usePathname()
  const params = useSearchParams()
  const state = useMemo(() => parseCatalogSearch(params), [params])

  const write = useCallback(
    (updates: Partial<CatalogSearch>) =>
      window.history.replaceState(
        null,
        '',
        `${pathname}${catalogSearchQuery({ ...state, ...updates })}`
      ),
    [pathname, state]
  )

  const [localSearch, setLocalSearch] = useDebouncedUrlText({
    urlText: state.search,
    inSync: useCallback((text: string) => text === state.search, [state.search]),
    commit: useCallback(
      (search: string) => {
        // "Most popular" was the default until now, not the player's choice: the search ranks by relevance.
        const wasDefault = searchTerm(state.search) === undefined && state.sort === 'popular'
        const sort = wasDefault ? undefined : state.sort
        write({ search, sort, page: 1 })
      },
      [write, state.search, state.sort]
    ),
  })

  const setPage = useCallback((page: number) => write({ page }), [write])

  return {
    state,
    activeCount: activeFilterCount(state),
    localSearch,
    setLocalSearch,
    change: (updates) => write({ ...updates, page: 1 }),
    setPage,
    clearFilters: () => write({ ...NO_FILTERS, page: 1 }),
    clearAll: () => {
      setLocalSearch('')
      write({ ...NO_FILTERS, search: '', page: 1 })
    },
  }
}
