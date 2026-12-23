import { useLocale, useTranslations } from 'next-intl'
import type { GameBySlugResponse, GameDetailsDto } from '@squadzr/schemas'
import { GamePageJsonLd } from '@/components/seo/json-ld'
import { absoluteUrl } from '@/lib/site-metadata'
import { cn } from '@/lib/utils'
import { GameAbout } from './game-about'
import { GameGlow } from './game-glow'
import { GameHead } from './game-head'
import { GameLiveSquads } from './game-live-squads'
import { GameMediaProvider, type GameImage } from './game-media'
import { GamePageHeader } from './game-page-header'
import { gamePageBreadcrumbs } from './game-page-texts'
import { GamePlayer } from './game-player'
import { SimilarGames } from './similar-games'

/** The images the player offers, of those the catalog holds. */
const PLAYER_IMAGE_LIMIT = 5

function playerImages(details: GameDetailsDto | undefined): readonly GameImage[] {
  return details?.screenshots.slice(0, PLAYER_IMAGE_LIMIT) ?? []
}

/** The left column's side margins from 901px, where the squads column takes the right. */
const COLUMN_CLASSES = 'min-w-0 min-[901px]:pr-7 min-[901px]:pl-(--game-pad)'

/**
 * A Game Page: the game on the left and its Open Squads live on the right, the way a stream sits beside
 * its chat. From 901px the squads column is as tall as the window and sticks while the page scrolls;
 * below, the page is one column in the order of the markup: the player, the name, the squads, then what
 * the game is. The game comes from the catalog, in the server HTML. A game no import has detailed yet
 * shows what the catalog does know. The layout adds the footer.
 */
export function GamePage({ entry }: { readonly entry: GameBySlugResponse }) {
  const t = useTranslations('games')
  const locale = useLocale()
  const { details } = entry
  const { game, openSquadCount } = entry.game
  const images = playerImages(details)
  const similarGames = details?.similarGames ?? []

  return (
    <div className="relative [--game-pad:clamp(20px,5vw,80px)]">
      <GamePageJsonLd
        breadcrumbs={gamePageBreadcrumbs(game, locale, t).map((crumb) => ({
          name: crumb.name,
          url: absoluteUrl(crumb.href),
        }))}
      />
      <GamePageHeader slug={game.slug} />
      <main className="relative isolate">
        <GameMediaProvider images={images} coverUrl={game.coverUrl}>
          <GameGlow />
          <div className="min-[901px]:grid min-[901px]:grid-cols-[minmax(0,1fr)_400px] min-[901px]:grid-rows-[auto_1fr]">
            <div className={cn(COLUMN_CLASSES, 'pt-18 min-[901px]:pt-21')}>
              <GamePlayer name={game.name} trailerVideoId={details?.trailerVideoId ?? null} />
              <GameHead
                game={game}
                developers={details?.developers ?? []}
                showCover={images.length > 0}
              />
            </div>
            <GameLiveSquads game={game} openSquadCount={openSquadCount} />
            <div className={cn(COLUMN_CLASSES, 'px-5 pt-11 pb-16')}>
              <GameAbout game={game} details={details} />
              {similarGames.length > 0 && <SimilarGames games={similarGames} />}
            </div>
          </div>
        </GameMediaProvider>
      </main>
    </div>
  )
}
