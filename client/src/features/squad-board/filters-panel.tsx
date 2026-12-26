import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import { PlatformLanguageOptions } from '@/components/ds/platform-language-options'
import { Segmented } from '@/components/ds/segmented'
import { querySquadList, rankTagOptions, type UseSquadFiltersReturn } from '@/features/squad-list'
import { AvailabilityOptions } from './availability-options'
import { TagFilter } from './tag-filter'
import { useLoadedBoardSquads } from './use-squad-board-data'

interface FiltersPanelProps {
  readonly filters: UseSquadFiltersReturn
  /** Closes the panel: the main button does it once the viewer has seen the result. */
  readonly onClose: () => void
}

/**
 * Does not wait for the list; tag options come from the unfiltered list, so they stay put while
 * filtering.
 */
export function FiltersPanel({ filters, onClose }: FiltersPanelProps) {
  const t = useTranslations('ds.board')
  const squads = useLoadedBoardSquads()
  const [tagText, setTagText] = useState('')
  const resultCount = squads && querySquadList(squads, filters.query).matching.length

  const clearAll = () => {
    setTagText('')
    filters.clearFilters()
  }

  return (
    <div className="flex flex-col gap-5.5">
      <div className="flex items-center justify-between gap-3 max-sm:pr-12">
        <span aria-hidden="true" className="type-panel-title-sm text-text">
          {t('panelTitle')}
        </span>
        <Button variant="ghost" size="sm" onClick={clearAll}>
          {t('clearAll')}
        </Button>
      </div>

      <AvailabilityOptions value={filters.filter} onChange={filters.setFilter} />

      <PlatformLanguageOptions
        platform={filters.platform}
        language={filters.language}
        onPlatformChange={filters.setPlatform}
        onLanguageChange={filters.setLanguage}
      />

      <TagFilter
        options={rankTagOptions(squads ?? [], filters.tags)}
        text={tagText}
        onTextChange={setTagText}
        selected={filters.tags}
        onToggle={filters.toggleTag}
      />

      <fieldset className="m-0 border-0 p-0">
        <legend className="type-label text-muted mb-2.5 p-0">{t('sort')}</legend>
        <Segmented
          label={t('sort')}
          fluid
          value={filters.sort}
          onChange={filters.setSort}
          options={[
            { value: 'newest', label: t('sortNewest') },
            { value: 'oldest', label: t('sortOldest') },
          ]}
        />
      </fieldset>

      <Button size="lg" full onClick={onClose}>
        {resultCount === undefined ? t('showUnknown') : t('show', { count: resultCount })}
      </Button>
    </div>
  )
}
