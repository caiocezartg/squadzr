import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import { PlatformIcon } from '@/components/ds/platform-icon'
import { Tag } from '@/components/ds/tag'
import { squadSizeLabel } from './squad-size-label'
import type { CatalogFilters } from './use-catalog-filters'

/** The active filters as removable chips, with a "Clear" link; nothing without one. */
export function CatalogFilterChips({ filters }: { readonly filters: CatalogFilters }) {
  const t = useTranslations()
  const { state, change } = filters
  if (filters.activeCount === 0) return null

  return (
    <div
      role="group"
      aria-label={t('ds.board.chipsLabel')}
      className="mt-3 flex min-h-8.5 flex-wrap items-center gap-2"
    >
      {state.genre && (
        <Tag
          variant="removable"
          label={t(`genres.${state.genre}`)}
          onClick={() => change({ genre: undefined })}
        />
      )}
      {state.platform && (
        <Tag
          variant="removable"
          label={t(`platforms.${state.platform}`)}
          icon={<PlatformIcon platform={state.platform} className="size-3" />}
          onClick={() => change({ platform: undefined })}
        />
      )}
      {state.size && (
        <Tag
          variant="removable"
          label={t('gamesCatalog.sizeChip', { size: squadSizeLabel(state.size) })}
          onClick={() => change({ size: undefined })}
        />
      )}
      {state.onlyOpen && (
        <Tag
          variant="removable"
          label={t('gamesCatalog.onlyOpen')}
          onClick={() => change({ onlyOpen: false })}
        />
      )}
      <Button variant="link" size="sm" onClick={filters.clearFilters}>
        {t('ds.board.clear')}
      </Button>
    </div>
  )
}
