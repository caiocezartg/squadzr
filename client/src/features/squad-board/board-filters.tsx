import { useTranslations } from 'next-intl'
import { FilterBar } from '@/components/ds/filter-bar'
import type { UseSquadFiltersReturn } from '@/features/squad-list'
import { FilterChips } from './filter-chips'
import { FiltersPanel } from './filters-panel'

interface BoardFiltersProps {
  readonly filters: UseSquadFiltersReturn
}

/**
 * The board's filter controls: the search bar with its panel, and the removable chips of the active
 * filters under it. The bar and the chips come from the URL alone, so they render while the list
 * loads; the panel reads the list without waiting for it.
 */
export function BoardFilters({ filters }: BoardFiltersProps) {
  const t = useTranslations('ds.board')

  return (
    <>
      <FilterBar
        searchLabel={t('searchLabel')}
        searchPlaceholder={t('searchPlaceholder')}
        search={filters.localSearch}
        onSearchChange={filters.setLocalSearch}
        activeFilterCount={filters.activeFilterCount}
        panel={(close) => <FiltersPanel filters={filters} onClose={close} />}
      />
      <FilterChips filters={filters} />
    </>
  )
}
