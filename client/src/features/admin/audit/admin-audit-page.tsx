'use client'

import { FileText } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { AuditEntriesResponse } from '@squadzr/schemas'
import { AdminLoadError, ListEmpty, ListSkeleton } from '../shared/list-states'
import { PagedList } from '../shared/paged-list'
import { AdminPageHeader } from '../shell/admin-page-header'
import { useAuditEntries } from './audit-query'
import { AuditRowList } from './audit-row-list'
import { AuditTable } from './audit-table'
import { useAuditPage } from './use-audit-page'

/** Skeleton only for a page the cache never held; see `useAuditEntries`. */
export function AdminAuditPage() {
  const t = useTranslations('admin.audit')
  const [page, goTo] = useAuditPage()
  const query = useAuditEntries(page)

  return (
    <>
      <AdminPageHeader title={t('title')} description={t('description')} />
      {query.data ? (
        <AuditResults data={query.data} page={page} onPageChange={goTo} />
      ) : query.isError ? (
        <AdminLoadError message={t('loadError')} onRetry={() => void query.refetch()} />
      ) : (
        <ListSkeleton label={t('loading')} />
      )}
    </>
  )
}

interface AuditResultsProps {
  readonly data: AuditEntriesResponse
  /** The page the URL asks for, which `data` may still be the previous one of. */
  readonly page: number
  readonly onPageChange: (page: number) => void
}

function AuditResults({ data, page, onPageChange }: AuditResultsProps) {
  const t = useTranslations('admin.audit')

  if (data.total === 0) {
    return (
      <ListEmpty icon={FileText} title={t('empty.title')} description={t('empty.description')} />
    )
  }

  // A page past the end answers no entries with the real total: it offers the first page instead of
  // a pagination that has no place for it.
  if (data.items.length === 0) {
    return (
      <ListEmpty
        icon={FileText}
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
      table={<AuditTable entries={data.items} />}
      rows={<AuditRowList entries={data.items} />}
    />
  )
}
