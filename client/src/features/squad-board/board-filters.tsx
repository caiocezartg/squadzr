import { useState, type ComponentProps } from 'react'
import { FilterIcon } from '@/components/icons/squad-icons'
import { useTranslations } from 'next-intl'
import { Popover } from '@/components/ds/popover'
import { SearchField } from '@/components/ds/search-field'
import type { UseSquadFiltersReturn } from '@/features/squad-list'
import { cn } from '@/lib/utils'
import { FilterChips } from './filter-chips'
import { FiltersPanel } from './filters-panel'

interface BoardFiltersProps {
  readonly filters: UseSquadFiltersReturn
}

/**
 * The board's filter controls: one search bar with a "Filters" button, which opens the panel, and the
 * removable chips of the active filters under it. The bar and the chips come from the URL alone, so
 * they render while the list loads; the panel reads the list without waiting for it.
 */
export function BoardFilters({ filters }: BoardFiltersProps) {
  const t = useTranslations('ds.board')
  const [open, setOpen] = useState(false)

  return (
    <>
      <div className="bg-card relative z-5 flex items-center gap-1.5 p-1.5">
        <div className="min-w-0 flex-1">
          <SearchField
            variant="bare"
            label={t('searchLabel')}
            placeholder={t('searchPlaceholder')}
            value={filters.localSearch}
            onChange={filters.setLocalSearch}
          />
        </div>
        <span aria-hidden="true" className="bg-track mx-1.5 h-6.5 w-px shrink-0" />
        <Popover
          title={t('panelTitle')}
          hideTitle
          bottomSheet
          align="end"
          open={open}
          onOpenChange={setOpen}
          className="p-5.5 sm:w-105 sm:max-w-[calc(100vw-2rem)]"
          trigger={<FiltersButton open={open} count={filters.activeFilterCount} />}
        >
          <FiltersPanel filters={filters} onClose={() => setOpen(false)} />
        </Popover>
      </div>
      <FilterChips filters={filters} />
    </>
  )
}

/** The popover hands its trigger behaviour to this element, so it spreads what it is given onto the button. */
function FiltersButton({
  open,
  count,
  ...triggerProps
}: ComponentProps<'button'> & {
  readonly open: boolean
  readonly count: number
}) {
  const t = useTranslations('ds.board')

  return (
    <button
      type="button"
      {...triggerProps}
      className={cn(
        'press focus-visible:outline-mint inline-flex min-h-11.5 shrink-0 items-center gap-2.25 px-4 font-body text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2',
        open
          ? 'bg-text [--icon-cut:var(--color-text)] [--icon-ping:var(--color-text)] text-bg'
          : 'bg-raised-2 [--icon-cut:var(--color-raised-2)] text-text hover-fine:bg-track hover-fine:[--icon-cut:var(--color-track)]'
      )}
    >
      <FilterIcon aria-hidden="true" className="size-5.5" />
      {t('filters')}
      {count > 0 && (
        <>
          <span
            aria-hidden="true"
            className={cn(
              'font-mono px-1.5 py-0.5 text-[11px] font-extrabold',
              open ? 'bg-bg text-mint' : 'bg-mint text-mint-ink'
            )}
          >
            {count}
          </span>
          <span className="sr-only">{t('activeFilters', { count })}</span>
        </>
      )}
    </button>
  )
}
