'use client'

import { useTranslations } from 'next-intl'
import { GAME_SEARCH_MAX_LENGTH } from '@squadzr/schemas'
import { FilterBar } from '@/components/ds/filter-bar'
import { LoadError } from '@/components/ds/load-error'
import { CatalogFilterChips } from './catalog-filter-chips'
import { CatalogFiltersPanel } from './catalog-filters-panel'
import { CatalogResults } from './catalog-results'
import { GamesCatalogSkeleton } from './catalog-skeleton'
import { GenreChips } from './genre-chips'
import { isRanking } from './catalog-paging'
import { useCatalogFilters } from './use-catalog-filters'
import { useCatalogPage } from './use-catalog-page'

/**
 * The Games page: the catalog by popularity, with search, filters, order and pages held by the URL.
 * The bar and the chips come from the URL alone, so they work while the list loads or after it failed.
 */
export function GamesCatalogView() {
  const t = useTranslations('gamesCatalog')
  const filters = useCatalogFilters()
  const catalog = useCatalogPage(filters.state)
  const total = catalog.isPlaceholderData ? undefined : catalog.data?.total

  return (
    <div className="@container mx-auto flex max-w-7xl flex-col px-4 pt-6 pb-12 sm:px-6 lg:px-10 lg:pt-7.5">
      <h1 className="type-page-title max-sm:text-[44px]">{t('title')}</h1>
      <p className="type-body text-text-3 mt-2.5 mb-4.5">{t('description')}</p>

      <FilterBar
        searchLabel={t('searchLabel')}
        searchPlaceholder={t('searchPlaceholder')}
        search={filters.localSearch}
        searchMaxLength={GAME_SEARCH_MAX_LENGTH}
        onSearchChange={filters.setLocalSearch}
        activeFilterCount={filters.activeCount}
        panel={(close) => <CatalogFiltersPanel filters={filters} total={total} onClose={close} />}
      />
      <GenreChips
        genre={filters.state.genre}
        onChange={(genre) => filters.change({ genre })}
        className="mt-3"
      />
      <CatalogFilterChips filters={filters} />

      {catalog.data ? (
        <CatalogResults
          catalog={catalog.data}
          filters={filters}
          loading={catalog.isPlaceholderData}
        />
      ) : catalog.isError ? (
        <div className="mt-6.5">
          <LoadError
            message={t('loadError')}
            retryLabel={t('retry')}
            onRetry={() => void catalog.refetch()}
          />
        </div>
      ) : (
        <GamesCatalogSkeleton numbered={isRanking(filters.state) && filters.state.page === 1} />
      )}
    </div>
  )
}
