/**
 * Public interface shared by the Squad Board and the Game Page. `useAppSquadSearch` reads and
 * writes the caller's App Router location, so the list owns no router. Compose other lists from
 * `SquadCard`.
 */
export { SquadCard, type SquadCardProps } from './squad-card'
export { SquadGrid, type SquadGridProps } from './squad-grid'
export { SquadRow } from './squad-row'
export { EmptySeats } from './empty-seats'
export type { SquadStatusFilter } from './squads-search'
export { querySquadList, type SquadListQuery, type SquadListResult } from './squad-list-query'
export { useAppSquadSearch } from './use-app-squad-search'
export {
  useSquadFilters,
  type SquadSearchAccess,
  type UseSquadFiltersReturn,
} from './use-squad-filters'
export { hasEveryTag, normalizeTag, rankTagOptions } from './squad-tags'
