import { useId, type ReactNode } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { GAME_SQUAD_SIZES, PLATFORMS, type GameSquadSize } from '@squadzr/schemas'
import { Button } from '@/components/ds/button'
import { ChoiceChips } from '@/components/ds/choice-chips'
import { PlatformIcon } from '@/components/ds/platform-icon'
import { Segmented } from '@/components/ds/segmented'
import { CATALOG_GENRES } from './catalog-genres'
import { roundedCount } from './rounded-count'
import { squadSizeLabel } from './squad-size-label'
import { GenreChips } from './genre-chips'
import type { CatalogFilters } from './use-catalog-filters'

interface CatalogFiltersPanelProps {
  readonly filters: CatalogFilters
  /** The games the filters leave, or `undefined` while that is not known. */
  readonly total: number | undefined
  readonly onClose: () => void
}

/** Every filter of the Games page, one choice per group; each change applies at once. */
export function CatalogFiltersPanel({ filters, total, onClose }: CatalogFiltersPanelProps) {
  const t = useTranslations('gamesCatalog')
  const tBoard = useTranslations('ds.board')
  const tPlatforms = useTranslations('platforms')
  const format = useFormatter()
  const { state, change } = filters

  return (
    <div className="flex flex-col gap-5.5">
      <div className="flex items-center justify-between gap-3 max-sm:pr-12">
        <span aria-hidden="true" className="type-panel-title-sm text-text">
          {tBoard('panelTitle')}
        </span>
        <Button variant="ghost" size="sm" onClick={filters.clearFilters}>
          {tBoard('clearAll')}
        </Button>
      </div>

      <Group label={t('squads')}>
        {() => (
          <Segmented
            label={t('squads')}
            fluid
            value={state.onlyOpen ? 'open' : 'all'}
            onChange={(value) => change({ onlyOpen: value === 'open' })}
            options={[
              { value: 'all', label: t('allGames') },
              { value: 'open', label: t('onlyOpen') },
            ]}
          />
        )}
      </Group>

      <Group label={t('squadSize')}>
        {() => (
          <Segmented<GameSquadSize | 'all'>
            label={t('squadSize')}
            fluid
            value={state.size ?? 'all'}
            onChange={(value) => change({ size: value === 'all' ? undefined : value })}
            options={[
              { value: 'all', label: t('anySize') },
              ...GAME_SQUAD_SIZES.map((value) => ({ value, label: squadSizeLabel(value) })),
            ]}
          />
        )}
      </Group>

      <Group label={tBoard('platform')}>
        {(labelId) => (
          <ChoiceChips
            labelledBy={labelId}
            options={[
              { value: 'all', label: tBoard('platformAll') },
              ...PLATFORMS.map((value) => ({
                value,
                label: tPlatforms(value),
                icon: <PlatformIcon platform={value} className="size-3" />,
              })),
            ]}
            value={state.platform ?? 'all'}
            onChange={(value) => change({ platform: value === 'all' ? undefined : value })}
          />
        )}
      </Group>

      <Group label={t('genre')}>
        {(labelId) => (
          <GenreChips
            labelledBy={labelId}
            genres={CATALOG_GENRES}
            genre={state.genre}
            onChange={(genre) => change({ genre })}
          />
        )}
      </Group>

      <Button size="lg" full onClick={onClose}>
        {total === undefined
          ? t('showUnknown')
          : t('show', { count: total, shown: roundedCount(total, format.number) })}
      </Button>
    </div>
  )
}

/** A filter under its label; the control gets the label's id. */
function Group({
  label,
  children,
}: {
  readonly label: string
  readonly children: (labelId: string) => ReactNode
}) {
  const labelId = useId()

  return (
    <div>
      <span id={labelId} className="type-label text-muted mb-2.5 block">
        {label}
      </span>
      {children(labelId)}
    </div>
  )
}
