import { useLocale, useTranslations } from 'next-intl'
import type { Game } from '@/types'
import { gameByline } from './game-page-texts'

interface GameHeadProps {
  readonly game: Game
  readonly developers: readonly string[]
  /** The cover beside the name; a game without images already shows it in the player. */
  readonly showCover: boolean
}

/** The game's cover, its name, which is the page's heading, and one line on who made it and for what. */
export function GameHead({ game, developers, showCover }: GameHeadProps) {
  const t = useTranslations('games')
  const byline = gameByline(game, developers, useLocale(), t)

  // Positioned, so the player's shadow falls behind it.
  return (
    <div className="relative mt-6.5 flex items-center gap-5.5 max-[901px]:px-5">
      {showCover && (
        <img
          src={game.coverUrl}
          alt={t('player.cover', { name: game.name })}
          width={84}
          height={112}
          decoding="async"
          className="aspect-3/4 w-21 shrink-0 self-start object-cover"
        />
      )}
      <div className="min-w-0">
        <h1 className="font-hero text-[clamp(30px,9vw,34px)] min-[901px]:text-[clamp(34px,4.2vw,60px)] leading-[1.08] text-balance uppercase wrap-anywhere">
          {game.name}
        </h1>
        {byline && <p className="text-text-2 mt-2 text-base">{byline}</p>}
      </div>
    </div>
  )
}
