import type { CatalogGameDto } from '@squadzr/schemas'
import { NUMBERED_ROW } from './catalog-skeleton'
import { GameCard } from './game-card'

interface NumberedGamesProps {
  readonly games: readonly CatalogGameDto[]
  readonly years: ReadonlyMap<string, number>
}

/** The most popular games in larger covers with their rank. It scrolls sideways where five do not fit. */
export function NumberedGames({ games, years }: NumberedGamesProps) {
  return (
    <ol className={NUMBERED_ROW}>
      {games.map((entry, index) => (
        <li key={entry.game.id} className="min-w-0 snap-start">
          <GameCard entry={entry} releaseYear={years.get(entry.game.id)} rank={index + 1} />
        </li>
      ))}
    </ol>
  )
}
