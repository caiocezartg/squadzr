import * as z from 'zod/mini'
import {
  GAME_SEARCH_MAX_LENGTH,
  GAME_SQUAD_SIZES,
  GAMES_CATALOG_SORTS,
  PLATFORMS,
  normalizeSearchText,
  type GameSquadSize,
  type GamesCatalogSort,
  type Platform,
} from '@squadzr/schemas'
import { lenient } from '@/lib/url-search'
import { CATALOG_GENRES, type CatalogGenre } from './catalog-genres'

/** Keeps the offset of a hand-written page inside what the API accepts. */
const MAX_PAGE = 100_000

/** The Games page's URL. Each parameter is parsed on its own, so a bad one never throws. */
const catalogSearchSchema = z.object({
  search: lenient(z.string()),
  genre: lenient(z.enum(CATALOG_GENRES)),
  platform: lenient(z.enum(PLATFORMS)),
  size: lenient(z.enum(GAME_SQUAD_SIZES)),
  open: lenient(z.literal('true')),
  sort: lenient(z.enum(GAMES_CATALOG_SORTS)),
  page: lenient(z.coerce.number().check(z.int(), z.gte(1), z.lte(MAX_PAGE))),
})

/** The state of the Games page. An absent filter is "any". */
export interface CatalogSearch {
  readonly search: string
  readonly genre?: CatalogGenre
  readonly platform?: Platform
  readonly size?: GameSquadSize
  readonly onlyOpen: boolean
  /** The order in use; `undefined` while a search ranks by relevance. */
  readonly sort?: GamesCatalogSort
  readonly page: number
}

/** The text the API searches by, or `undefined` when nothing is left of it, as with only punctuation. */
export function searchTerm(search: string): string | undefined {
  const term = search.trim().slice(0, GAME_SEARCH_MAX_LENGTH)
  return normalizeSearchText(term) === '' ? undefined : term
}

export function parseCatalogSearch(params: URLSearchParams): CatalogSearch {
  const {
    open,
    search = '',
    sort,
    page = 1,
    ...filters
  } = catalogSearchSchema.parse(Object.fromEntries(params))
  const defaultSort = searchTerm(search) === undefined ? 'popular' : undefined

  return { ...filters, search, onlyOpen: open === 'true', sort: sort ?? defaultSort, page }
}

/** The query string of a state, `?` included, without what holds its default. */
export function catalogSearchQuery(state: CatalogSearch): string {
  const isDefaultSort = state.sort === 'popular' && searchTerm(state.search) === undefined
  const entries = {
    search: state.search,
    genre: state.genre,
    platform: state.platform,
    size: state.size,
    open: state.onlyOpen ? 'true' : undefined,
    sort: isDefaultSort ? undefined : state.sort,
    page: state.page === 1 ? undefined : String(state.page),
  }

  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(entries)) if (value) params.set(name, value)
  const query = params.toString()
  return query === '' ? '' : `?${query}`
}

export function activeFilterCount({ genre, platform, size, onlyOpen }: CatalogSearch): number {
  return [genre, platform, size, onlyOpen].filter(Boolean).length
}
