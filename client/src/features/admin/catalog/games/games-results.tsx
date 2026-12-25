'use client'

import { Gamepad2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { AdminGamesResponse } from '@squadzr/schemas'
import { ListEmpty } from '../../shared/list-states'
import { PagedList } from '../../shared/paged-list'
import { GamesRowList } from './games-row-list'
import { GamesTable } from './games-table'

interface GamesResultsProps {
  readonly data: AdminGamesResponse
  /** A search or a status is set, so an empty answer is a no-match. */
  readonly filtered: boolean
  /** The page the URL asks for, which `data` may still be the previous one of. */
  readonly page: number
  /** True while `data` is the previous filters' or page's, so it cannot speak for the new one. */
  readonly stale: boolean
  readonly onPageChange: (page: number) => void
  readonly onClearFilters: () => void
}

export function GamesResults({
  data,
  filtered,
  page,
  stale,
  onPageChange,
  onClearFilters,
}: GamesResultsProps) {
  const t = useTranslations('admin.catalog.games')

  // An empty answer belongs to the filters and page it was read for: until the new one lands, say nothing.
  if (stale && data.items.length === 0) return null

  if (data.total === 0 && filtered) {
    return (
      <ListEmpty
        icon={Gamepad2}
        title={t('noMatch.title')}
        description={t('noMatch.description')}
        action={{ label: t('noMatch.action'), onClick: onClearFilters }}
      />
    )
  }

  if (data.total === 0) {
    return (
      <ListEmpty icon={Gamepad2} title={t('empty.title')} description={t('empty.description')} />
    )
  }

  // A page past the end answers no games with the real total: it offers the first page instead.
  if (data.items.length === 0) {
    return (
      <ListEmpty
        icon={Gamepad2}
        title={t('pastEnd.title')}
        action={{ label: t('pastEnd.action'), onClick: () => onPageChange(1) }}
      />
    )
  }

  return (
    <PagedList
      total={data.total}
      page={page}
      onPageChange={onPageChange}
      table={<GamesTable games={data.items} />}
      rows={<GamesRowList games={data.items} />}
    />
  )
}
