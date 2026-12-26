'use client'

import { Users } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { ADMIN_USER_SEARCH_MAX_LENGTH, type AdminUsersResponse } from '@squadzr/schemas'
import { AdminLoadError, ListEmpty, ListSkeleton } from '../shared/list-states'
import { PagedList } from '../shared/paged-list'
import { SearchField } from '@/components/ds/search-field'
import { cn } from '@/lib/utils'
import { AdminPageHeader } from '../shell/admin-page-header'
import { useUsersSearch } from './use-users-search'
import { useAdminUsers } from './users-query'
import { UsersRowList } from './users-row-list'
import { UsersTable } from './users-table'

/**
 * The Users page. The search matches a name, Discord id or user id. The skeleton is only for a
 * search and page the cache never held; otherwise the previous results stay until the new ones
 * land.
 */
export function AdminUsersPage() {
  const t = useTranslations('admin.users')
  const { search, page, draft, setDraft, clear, goTo } = useUsersSearch()
  const query = useAdminUsers(search, page)

  return (
    <>
      <AdminPageHeader title={t('title')} description={t('description')} />
      <SearchField
        label={t('search.label')}
        placeholder={t('search.placeholder')}
        value={draft}
        onChange={setDraft}
        onClear={clear}
        maxLength={ADMIN_USER_SEARCH_MAX_LENGTH}
        className="sm:max-w-md"
      />
      {query.data ? (
        <div
          aria-busy={query.isPlaceholderData}
          className={cn(query.isPlaceholderData && 'opacity-70')}
        >
          <UsersResults
            data={query.data}
            search={search}
            page={page}
            stale={query.isPlaceholderData}
            onPageChange={goTo}
            onClearSearch={clear}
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

interface UsersResultsProps {
  readonly data: AdminUsersResponse
  /** The search and page the URL asks for, which `data` may still be the previous one of. */
  readonly search: string
  readonly page: number
  /** True while `data` is the previous search's or page's, so it cannot speak for the new one. */
  readonly stale: boolean
  readonly onPageChange: (page: number) => void
  readonly onClearSearch: () => void
}

function UsersResults({
  data,
  search,
  page,
  stale,
  onPageChange,
  onClearSearch,
}: UsersResultsProps) {
  const t = useTranslations('admin.users')

  // An empty answer belongs to the search and page it was read for: until the new one lands, say nothing.
  if (stale && data.items.length === 0) return null

  if (data.total === 0 && search) {
    return (
      <ListEmpty
        icon={Users}
        title={t('noMatch.title', { search })}
        description={t('noMatch.description')}
        action={{ label: t('noMatch.action'), onClick: onClearSearch }}
      />
    )
  }

  if (data.total === 0) {
    return <ListEmpty icon={Users} title={t('empty.title')} description={t('empty.description')} />
  }

  // A page past the end answers no people with the real total: it offers the first page instead.
  if (data.items.length === 0) {
    return (
      <ListEmpty
        icon={Users}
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
      table={<UsersTable users={data.items} />}
      rows={<UsersRowList users={data.items} />}
    />
  )
}
