import { useEffect, useRef } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { EmptyState } from '@/components/ds/empty-state'
import { Pagination } from '@/components/ds/pagination'
import { GamesIcon } from '@/components/icons/squad-icons'
import { releaseYearsToShow } from '@/lib/release-years'
import { NUMBERED_GAMES, catalogPageCount } from './catalog-paging'
import { CatalogSort } from './catalog-sort'
import { CATALOG_GRID, GamesCatalogSkeleton } from './catalog-skeleton'
import { GameCard } from './game-card'
import { NumberedGames } from './numbered-games'
import { roundedCount } from './rounded-count'
import type { CatalogFilters } from './use-catalog-filters'
import type { CatalogPage } from './use-catalog-page'

interface CatalogResultsProps {
  readonly catalog: CatalogPage
  readonly filters: CatalogFilters
  /** The catalog shown is still the previous one: the page asked for is loading. */
  readonly loading: boolean
}

/**
 * A page of games under its title and order. The numbered row opens the first page of the plain "Most
 * popular" list; any other page is all grid, under the number of results.
 */
export function CatalogResults({ catalog, filters, loading }: CatalogResultsProps) {
  const t = useTranslations('gamesCatalog')
  const format = useFormatter()
  const { state, setPage } = filters
  const { games, total, ranking } = catalog
  const numbered = ranking && catalog.page === 1
  const pageCount = catalogPageCount(total, ranking)
  const topRef = useRef<HTMLDivElement>(null)
  const pageChanged = useRef(false)
  // A page past the end, from an old link or a catalog that shrank, moves to the last one.
  const pastEnd = !loading && total > 0 && state.page > pageCount

  useEffect(() => {
    if (pastEnd) setPage(pageCount)
  }, [pastEnd, pageCount, setPage])

  // The new page starts at its top, once it is there to be read.
  useEffect(() => {
    if (!pageChanged.current) return
    pageChanged.current = false
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    topRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  }, [catalog.page])

  if (pastEnd) return <GamesCatalogSkeleton numbered={false} />

  const years = releaseYearsToShow(games.map((entry) => entry.game))
  const numberedGames = numbered ? games.slice(0, NUMBERED_GAMES) : []
  const gridGames = numbered ? games.slice(NUMBERED_GAMES) : games

  return (
    <div ref={topRef} aria-busy={loading} className="scroll-mt-20 lg:scroll-mt-0">
      <div className="mt-6.5 mb-3.5 flex flex-wrap items-center justify-between gap-x-4.5 gap-y-1">
        <h2 className="type-panel-title-sm text-text">
          {numbered
            ? t('sortPopular')
            : t('results', { count: total, shown: roundedCount(total, format.number) })}
        </h2>
        <CatalogSort sort={state.sort} onChange={(sort) => filters.change({ sort })} />
      </div>

      {total === 0 ? (
        <EmptyState
          icon={<GamesIcon />}
          title={t('emptyTitle')}
          description={t('emptyDescription')}
          action={{ label: t('clearFilters'), onClick: filters.clearAll }}
        />
      ) : (
        <>
          {numbered && <NumberedGames games={numberedGames} years={years} />}
          {gridGames.length > 0 && (
            <ul className={CATALOG_GRID}>
              {gridGames.map((entry) => (
                <li key={entry.game.id} className="min-w-0">
                  <GameCard entry={entry} releaseYear={years.get(entry.game.id)} />
                </li>
              ))}
            </ul>
          )}
          <Pagination
            page={state.page}
            pageCount={pageCount}
            onPageChange={(page) => {
              if (page === state.page) return
              pageChanged.current = true
              setPage(page)
            }}
            className="mt-9 justify-center"
          />
        </>
      )}
    </div>
  )
}
