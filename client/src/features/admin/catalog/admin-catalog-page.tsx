'use client'

import { useRef, useState } from 'react'
import { History } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { CatalogImportRunDto, CatalogImportRunsResponse } from '@squadzr/schemas'
// The page parameter works the same on every paginated admin list.
import { AdminLoadError, ListEmpty, ListSkeleton } from '../shared/list-states'
import { PagedList } from '../shared/paged-list'
import { useAuditPage as useCatalogPage } from '../audit/use-audit-page'
import { CatalogHeader } from './catalog-header'
import { useCatalogImportRuns } from './use-catalog-import-runs'
import { RunImportPanel } from './run-import-panel'
import { RunPanel } from './run-panel'
import { RunsRowList } from './runs-row-list'
import { RunsTable, type OpenRun } from './runs-table'

/** The Import runs tab. Skeleton only for a page the cache never held. */
export function AdminCatalogPage() {
  const t = useTranslations('admin.catalog')
  const [page, goTo] = useCatalogPage()
  const query = useCatalogImportRuns(page)

  return (
    <>
      <CatalogHeader current="runs" />
      {query.data ? (
        <CatalogResults data={query.data} page={page} onPageChange={goTo} />
      ) : query.isError ? (
        <AdminLoadError message={t('loadError')} onRetry={() => void query.refetch()} />
      ) : (
        <ListSkeleton label={t('loading')} />
      )}
    </>
  )
}

interface CatalogResultsProps {
  readonly data: CatalogImportRunsResponse
  /** The page the URL asks for, which `data` may still be the previous one of. */
  readonly page: number
  readonly onPageChange: (page: number) => void
}

function CatalogResults({ data, page, onPageChange }: CatalogResultsProps) {
  return (
    <div className="flex flex-col gap-4.5">
      <RunImportPanel manualRun={data.manualRun} activeRun={data.activeRun} />
      <RunHistory data={data} page={page} onPageChange={onPageChange} />
    </div>
  )
}

function RunHistory({ data, page, onPageChange }: CatalogResultsProps) {
  const t = useTranslations('admin.catalog')
  const detail = useRunDetail()

  if (data.total === 0) {
    return (
      <ListEmpty icon={History} title={t('empty.title')} description={t('empty.description')} />
    )
  }

  // A page past the end answers no runs with the real total: it offers the first page instead of a
  // pagination that has no place for it.
  if (data.items.length === 0) {
    return (
      <ListEmpty
        icon={History}
        title={t('pastEnd.title')}
        action={{ label: t('pastEnd.action'), onClick: () => onPageChange(1) }}
      />
    )
  }

  const selectedId = detail.open ? (detail.run?.id ?? null) : null

  return (
    <>
      <PagedList
        total={data.total}
        page={page}
        onPageChange={onPageChange}
        table={<RunsTable runs={data.items} selectedId={selectedId} onOpen={detail.show} />}
        rows={<RunsRowList runs={data.items} selectedId={selectedId} onOpen={detail.show} />}
      />
      <RunPanel
        run={detail.run}
        open={detail.open}
        returnFocus={detail.opener}
        onClose={detail.hide}
      />
    </>
  )
}

/**
 * The run whose detail is open and the element that opened it, where focus returns. The run stays
 * after the panel closes, so its content holds while the panel slides out.
 */
function useRunDetail() {
  const opener = useRef<HTMLElement | null>(null)
  const [state, setState] = useState<{
    readonly run: CatalogImportRunDto | null
    readonly open: boolean
  }>({ run: null, open: false })

  const show: OpenRun = (run, element) => {
    opener.current = element
    setState({ run, open: true })
  }
  const hide = () => setState((current) => ({ ...current, open: false }))

  return { ...state, opener, show, hide }
}
