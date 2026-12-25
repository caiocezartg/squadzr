import { useState } from 'react'
import { Check } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import type { Game } from '@/types'
import { findMatchRange } from './search-text'

/**
 * The name split around the part the typed term matches once both are folded the way the
 * server's search folds them, so accents, case and punctuation do not matter. A name with no
 * such part (it was found by an alias or by similarity) comes back whole.
 */
function splitMatch(name: string, term: string): [string, string, string] {
  const range = findMatchRange(name, term)
  if (!range) return [name, '', '']
  const [start, end] = range
  return [name.slice(0, start), name.slice(start, end), name.slice(end)]
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .map((word) => word[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

/** The cover, or the game's initials when the image does not load. */
export function GameCover({ game, compact = false }: { game: Game; compact?: boolean }) {
  const [failed, setFailed] = useState(false)
  const size = compact ? 'h-10 w-7.5' : 'h-11 w-8.25'

  if (failed) {
    return (
      <span
        data-testid="game-initials"
        className={cn(
          'bg-track text-text-3 font-mono flex shrink-0 items-center justify-center text-[11px] font-extrabold',
          size
        )}
      >
        {initialsOf(game.name)}
      </span>
    )
  }

  return (
    <img
      src={game.coverThumbUrl}
      alt=""
      onError={() => setFailed(true)}
      className={cn('block shrink-0 object-cover', size)}
    />
  )
}

interface GameOptionProps {
  id: string
  game: Game
  /** The release year that tells the Game apart from a same-name one in the list. */
  year?: number
  /** The term the shown results answer, highlighted inside the name. */
  term: string
  selected: boolean
  active: boolean
  onSelect: () => void
  onHover: () => void
}

/** One result of the game search: cover, name with the match highlighted, genre and squad size. */
export function GameOption({
  id,
  game,
  year,
  term,
  selected,
  active,
  onSelect,
  onHover,
}: GameOptionProps) {
  const t = useTranslations('ds.createSquad')
  const [before, hit, after] = splitMatch(game.name, term)
  const sizes = { min: game.minPlayers, max: game.maxPlayers }
  const genre = game.genres[0]?.name
  const detail = genre ? t('gameDetail', { genre, ...sizes }) : t('gameDetailNoGenre', sizes)
  // A string, so the message never formats the year as a quantity.
  const yearLabel = year === undefined ? '' : t('gameYear', { year: String(year) })

  return (
    <li
      id={id}
      role="option"
      aria-selected={selected}
      aria-label={t('gameOption', {
        name: yearLabel ? `${game.name} ${yearLabel}` : game.name,
        detail,
      })}
      // Keep focus in the search field.
      onMouseDown={(event) => event.preventDefault()}
      onMouseEnter={onHover}
      onClick={onSelect}
      className={cn(
        'text-text flex min-h-15 cursor-default scroll-my-1 items-center gap-3.5 py-2 pr-3.5 pl-2',
        active ? 'bg-raised-2' : 'hover-fine:bg-raised',
        selected && 'shadow-[inset_2px_0_0_var(--color-mint)]'
      )}
    >
      <GameCover game={game} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.75">
        {/* The year stays whole when a long name is cut. */}
        <span className="flex min-w-0 items-baseline gap-1 text-[15px] font-bold">
          <span className="truncate">
            {before}
            {hit && (
              <mark className="text-mint bg-transparent underline decoration-1 underline-offset-3">
                {hit}
              </mark>
            )}
            {after}
          </span>
          {yearLabel && <span className="text-text-3 shrink-0">{yearLabel}</span>}
        </span>
        <span className="text-faint truncate text-xs">{detail}</span>
      </span>
      {selected && <Check aria-hidden className="text-mint size-4 shrink-0" strokeWidth={3} />}
    </li>
  )
}
