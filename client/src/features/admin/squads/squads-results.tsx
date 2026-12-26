'use client'

import { UsersRound } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { AdminSquadsResponse } from '@squadzr/schemas'
import { ListEmpty } from '../shared/list-states'
import { PagedList } from '../shared/paged-list'
import { SquadsRowList } from './squads-row-list'
import { SquadsTable, type OpenSquad } from './squads-table'

interface SquadsResultsProps {
  readonly data: AdminSquadsResponse
  /** A search or a Game is set, so an empty answer is a no-match. */
  readonly filtered: boolean
  /** The page the URL asks for, which `data` may still be the previous one of. */
  readonly page: number
  /** True while `data` is the previous filters' or page's, so it cannot speak for the new one. */
  readonly stale: boolean
  readonly selectedId: string | null
  readonly onOpen: OpenSquad
  readonly onPageChange: (page: number) => void
  readonly onClearFilters: () => void
}

export function SquadsResults({
  data,
  filtered,
  page,
  stale,
  selectedId,
  onOpen,
  onPageChange,
  onClearFilters,
}: SquadsResultsProps) {
  const t = useTranslations('admin.squads')

  // An empty answer belongs to the filters and page it was read for: until the new one lands, say nothing.
  if (stale && data.items.length === 0) return null

  if (data.total === 0 && filtered) {
    return (
      <ListEmpty
        icon={UsersRound}
        title={t('noMatch.title')}
        description={t('noMatch.description')}
        action={{ label: t('noMatch.action'), onClick: onClearFilters }}
      />
    )
  }

  if (data.total === 0) {
    return (
      <ListEmpty icon={UsersRound} title={t('empty.title')} description={t('empty.description')} />
    )
  }

  // A page past the end answers no Squads with the real total: it offers the first page instead.
  if (data.items.length === 0) {
    return (
      <ListEmpty
        icon={UsersRound}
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
      table={<SquadsTable squads={data.items} selectedId={selectedId} onOpen={onOpen} />}
      rows={<SquadsRowList squads={data.items} selectedId={selectedId} onOpen={onOpen} />}
    />
  )
}
