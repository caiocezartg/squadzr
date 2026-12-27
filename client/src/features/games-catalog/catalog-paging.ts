import { activeFilterCount, searchTerm, type CatalogSearch } from './catalog-search'

/** How many games the numbered row holds. */
export const NUMBERED_GAMES = 5

/** The page under a numbered row: 5 large games and three rows of six. */
const FIRST_RANKED_PAGE_SIZE = NUMBERED_GAMES + 18

const PAGE_SIZE = 24

/** Whether the list is the plain "Most popular", whose first page opens with the numbered row. */
export function isRanking(state: CatalogSearch): boolean {
  return (
    state.sort === 'popular' &&
    searchTerm(state.search) === undefined &&
    activeFilterCount(state) === 0
  )
}

interface CatalogSlice {
  readonly offset: number
  readonly limit: number
}

export function catalogSlice(page: number, ranking: boolean): CatalogSlice {
  if (!ranking) return { offset: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE }
  if (page === 1) return { offset: 0, limit: FIRST_RANKED_PAGE_SIZE }
  return { offset: FIRST_RANKED_PAGE_SIZE + (page - 2) * PAGE_SIZE, limit: PAGE_SIZE }
}

export function catalogPageCount(total: number, ranking: boolean): number {
  if (!ranking) return Math.max(1, Math.ceil(total / PAGE_SIZE))
  return 1 + Math.ceil(Math.max(0, total - FIRST_RANKED_PAGE_SIZE) / PAGE_SIZE)
}
