import { useTranslations } from 'next-intl'
import { ChoiceChips } from '@/components/ds/choice-chips'
import { QUICK_GENRES, type CatalogGenre } from './catalog-genres'

interface GenreChipsProps {
  readonly genre: CatalogGenre | undefined
  readonly onChange: (genre: CatalogGenre | undefined) => void
  /** The genres to offer; the main ones by default. */
  readonly genres?: readonly CatalogGenre[]
  /** The id of the text that names the group, when it is on the page. */
  readonly labelledBy?: string
  readonly className?: string
}

/** One genre at most, with "All" for none. No chip is chosen when the genre is not among them. */
export function GenreChips({
  genre,
  onChange,
  genres = QUICK_GENRES,
  labelledBy,
  className,
}: GenreChipsProps) {
  const t = useTranslations('gamesCatalog')
  const tGenres = useTranslations('genres')
  const chosen = genre ?? 'all'

  return (
    <ChoiceChips
      label={labelledBy ? undefined : t('genre')}
      labelledBy={labelledBy}
      options={[
        { value: 'all', label: t('allGenres') },
        ...genres.map((value) => ({ value, label: tGenres(value) })),
      ]}
      value={chosen === 'all' || genres.includes(chosen) ? chosen : null}
      onChange={(value) => onChange(value === 'all' ? undefined : value)}
      className={className}
    />
  )
}
