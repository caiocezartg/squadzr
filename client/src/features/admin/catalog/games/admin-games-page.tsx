'use client'

import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { CatalogHeader } from '../catalog-header'
import { GamesResults } from './games-results'
import { AdminLoadError, ListSkeleton } from '../../shared/list-states'
import { GamesSummary } from './games-summary'
import { GamesToolbar } from './games-toolbar'
import { useAdminGames } from './games-query'
import { useGamesSearch } from './use-games-search'

/**
 * The Catalog page's Games tab. The search matches names and aliases. The skeleton is only for a
 * list the cache never held.
 */
export function AdminGamesPage() {
  const t = useTranslations('admin.catalog.games')
  const filters = useGamesSearch()
  const query = useAdminGames(filters)

  return (
    <>
      <CatalogHeader current="games" />
      <GamesSummary />
      <GamesToolbar filters={filters} />
      {query.data ? (
        <div
          aria-busy={query.isPlaceholderData}
          className={cn(query.isPlaceholderData && 'opacity-70')}
        >
          <GamesResults
            data={query.data}
            filtered={filters.filtered}
            page={filters.page}
            stale={query.isPlaceholderData}
            onPageChange={filters.goTo}
            onClearFilters={filters.clearFilters}
          />
        </div>
      ) : query.isError ? (
        <AdminLoadError message={t('loadError')} onRetry={() => void query.refetch()} />
      ) : (
        <ListSkeleton label={t('loading')} />
      )}
    </>
  )
}
