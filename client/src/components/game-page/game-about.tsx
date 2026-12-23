import type { GameDetailsDto } from '@squadzr/schemas'
import { cn } from '@/lib/utils'
import type { Game } from '@/types'
import { GameFacts } from './game-facts'

/** The paragraphs of an IGDB summary, which separates them with one line break or more. */
function paragraphsOf(summary: string | null | undefined): readonly string[] {
  return (summary ?? '')
    .split(/\n+/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '')
}

/**
 * What the game is: its summary beside its facts, or its facts alone. IGDB writes the summary in English
 * and nothing translates it, so it is marked as English on both language versions of the page.
 */
export function GameAbout({
  game,
  details,
}: {
  readonly game: Game
  readonly details: GameDetailsDto | undefined
}) {
  const paragraphs = paragraphsOf(details?.summary)

  return (
    <div className="@container">
      <div
        className={cn(
          'grid gap-x-16 gap-y-10',
          paragraphs.length > 0 && '@2xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]'
        )}
      >
        {paragraphs.length > 0 && (
          <div
            lang="en"
            className="text-text-2 flex max-w-[62ch] flex-col gap-4 text-[17px]/[1.7] wrap-break-word"
          >
            {paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
        )}
        <GameFacts game={game} details={details} />
      </div>
    </div>
  )
}
