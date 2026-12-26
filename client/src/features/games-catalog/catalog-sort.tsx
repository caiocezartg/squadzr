import { useTranslations } from 'next-intl'
import { GAMES_CATALOG_SORTS, type GamesCatalogSort } from '@squadzr/schemas'
import { cn } from '@/lib/utils'

const LABEL_KEYS = {
  popular: 'sortPopular',
  'open-squads': 'sortOpenSquads',
  name: 'sortName',
} as const satisfies Record<GamesCatalogSort, string>

interface CatalogSortProps {
  /** `undefined` while a search ranks by relevance: no order looks selected. */
  readonly sort: GamesCatalogSort | undefined
  readonly onChange: (sort: GamesCatalogSort) => void
}

export function CatalogSort({ sort, onChange }: CatalogSortProps) {
  const t = useTranslations('gamesCatalog')

  return (
    <div role="group" aria-label={t('sort')} className="flex flex-wrap items-center gap-x-4.5">
      {GAMES_CATALOG_SORTS.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={value === sort}
          onClick={() => onChange(value)}
          className={cn(
            'press focus-visible:outline-mint min-h-11 text-[13px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2',
            value === sort
              ? 'text-text shadow-[inset_0_-2px_0_var(--color-mint)]'
              : 'text-text-3 hover-fine:text-text'
          )}
        >
          {t(LABEL_KEYS[value])}
        </button>
      ))}
    </div>
  )
}
