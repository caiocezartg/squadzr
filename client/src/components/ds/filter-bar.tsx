import { useState, type ComponentProps, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { FilterIcon } from '@/components/icons/squad-icons'
import { cn } from '@/lib/utils'
import { Popover } from './popover'
import { SearchField } from './search-field'

interface FilterBarProps {
  readonly searchLabel: string
  readonly searchPlaceholder: string
  readonly search: string
  /** The longest search the list takes. */
  readonly searchMaxLength?: number
  readonly onSearchChange: (search: string) => void
  readonly activeFilterCount: number
  /** The panel the "Filters" button opens; it gets the command that closes it. */
  readonly panel: (close: () => void) => ReactNode
}

/** A list's search with its "Filters" button, which opens the panel (a bottom sheet on a phone). */
export function FilterBar({
  searchLabel,
  searchPlaceholder,
  search,
  searchMaxLength,
  onSearchChange,
  activeFilterCount,
  panel,
}: FilterBarProps) {
  const t = useTranslations('ds.board')
  const [open, setOpen] = useState(false)

  return (
    <div className="bg-card relative z-5 flex items-center gap-1.5 p-1.5">
      <div className="min-w-0 flex-1">
        <SearchField
          variant="bare"
          label={searchLabel}
          placeholder={searchPlaceholder}
          value={search}
          maxLength={searchMaxLength}
          onChange={onSearchChange}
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
        className="p-5.5 scrollbar-thin sm:max-h-(--available-height) sm:w-105 sm:max-w-[calc(100vw-2rem)] sm:overflow-y-auto"
        trigger={<FiltersButton open={open} count={activeFilterCount} />}
      >
        {panel(() => setOpen(false))}
      </Popover>
    </div>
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
