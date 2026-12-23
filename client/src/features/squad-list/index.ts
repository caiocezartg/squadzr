/**
 * Public interface of the shared squad list capability. The Squad Board and My Squads render the
 * same squad grid, squad card and filter bar and validate the same URL search contract behind these
 * exports. The list query, the URL debounce and the card's cover behavior stay internal. The URL
 * access reads and writes the caller's App Router location through `useAppSquadSearch`, so the list
 * itself does not own a router. A Game Page lists its game's Squads as `SquadRow`s. Callers that
 * need a different list composition build it from `SquadCard` rather than copying it.
 */
export { SquadCard, type SquadCardProps } from './squad-card'
export { SquadGrid, type SquadGridProps } from './squad-grid'
export { SquadRow } from './squad-row'
export { EmptySeats } from './empty-seats'
export {
  squadsSearchQuery,
  squadsSearchSchema,
  type SquadsSearch,
  type SquadStatusFilter,
} from './squads-search'
export { querySquadList, type SquadListQuery, type SquadListResult } from './squad-list-query'
export { useAppSquadSearch } from './use-app-squad-search'
export {
  useSquadFilters,
  type SquadSearchAccess,
  type UseSquadFiltersReturn,
} from './use-squad-filters'
export { hasEveryTag, normalizeTag, rankTagOptions } from './squad-tags'
