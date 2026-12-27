import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { gamesCatalogResponseSchema, type GamesCatalogResponse } from '@squadzr/schemas'
import { api } from '@/lib/api'
import { catalogSlice, isRanking } from './catalog-paging'
import { searchTerm, type CatalogSearch } from './catalog-search'

/** A page of the catalog with the list it belongs to, which the view needs while the next one loads. */
export interface CatalogPage extends GamesCatalogResponse {
  /** Whether it is a page of the plain "Most popular" list. */
  readonly ranking: boolean
  readonly page: number
}

/** The API query of a state. Equal states give equal text, so it is also the cache key. */
function catalogApiQuery(state: CatalogSearch): string {
  const { offset, limit } = catalogSlice(state.page, isRanking(state))
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) })

  const term = searchTerm(state.search)
  if (term !== undefined) params.set('search', term)
  if (state.genre) params.set('genre', state.genre)
  if (state.platform) params.set('platform', state.platform)
  if (state.size) params.set('squadSize', state.size)
  if (state.onlyOpen) params.set('openSquads', 'true')
  if (state.sort) params.set('sort', state.sort)
  return params.toString()
}

/**
 * The page of games a state shows. A page already read shows at once and refreshes when stale; while
 * a new one loads, the data is still the previous page's.
 */
export function useCatalogPage(state: CatalogSearch) {
  const query = catalogApiQuery(state)

  return useQuery({
    queryKey: ['games', 'catalog', query],
    queryFn: async ({ signal }): Promise<CatalogPage> => ({
      ...(await api.get(`/api/games/catalog?${query}`, gamesCatalogResponseSchema, signal)),
      ranking: isRanking(state),
      page: state.page,
    }),
    placeholderData: keepPreviousData,
  })
}
