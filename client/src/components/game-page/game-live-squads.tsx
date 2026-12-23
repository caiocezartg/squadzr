'use client'

import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import { GameSquads } from '@/features/squad-board/game-squads'
import { useSquadJoining, type SquadJoining } from '@/features/squad-joining'
import { EmptySeats, SquadRow } from '@/features/squad-list'
import { createSquadForGameHref } from '@/lib/squad-links'
import { defaultPlayers } from '@/lib/squad-size'
import type { Game, PublicSquad } from '@/types'

/** The most Squads the loading state holds a place for. */
const PLACEHOLDER_LIMIT = 4

interface GameLiveSquadsProps {
  readonly game: Game
  /** The Open Squads the game's read counted, up to five minutes ago: what the loading state expects. */
  readonly openSquadCount: number
}

/**
 * The game's Open Squads, live: how many there are, each one joinable, and the way to create one. From
 * 901px it is a column as tall as the window that stays in view beside the game, and a longer list
 * scrolls inside it; below, it is a block of the page.
 */
export function GameLiveSquads({ game, openSquadCount }: GameLiveSquadsProps) {
  const t = useTranslations()
  const joining = useSquadJoining()

  return (
    <aside
      aria-label={t('games.live.label')}
      className="flex flex-col bg-[rgba(8,9,11,0.72)] max-[901px]:mt-6.5 max-[901px]:pt-2 min-[901px]:sticky min-[901px]:top-0 min-[901px]:col-start-2 min-[901px]:row-span-2 min-[901px]:row-start-1 min-[901px]:h-svh min-[901px]:pt-18"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <GameSquads
          gameId={game.id}
          fallback={<LiveSquadsPlaceholder game={game} openSquadCount={openSquadCount} />}
        >
          {(squads) =>
            squads.length > 0 ? (
              <OpenSquads squads={squads} joining={joining} />
            ) : (
              <NoOpenSquads game={game} />
            )
          }
        </GameSquads>
      </div>
      <div className="px-5 pt-4.5 pb-6 min-[901px]:px-6">
        <Button href={createSquadForGameHref(game.slug)} size="lg" full>
          {t('common.createSquad')}
        </Button>
      </div>
      {joining.authPrompt}
    </aside>
  )
}

function OpenSquads({
  squads,
  joining,
}: {
  readonly squads: readonly PublicSquad[]
  readonly joining: SquadJoining
}) {
  const t = useTranslations('games.live')

  return (
    <>
      <h2 className="font-hero px-5 pt-5 pb-4 text-[32px] leading-none uppercase min-[901px]:px-6">
        {t('count', { count: squads.length })}
      </h2>
      <ul className="scrollbar-thin min-[901px]:min-h-0 min-[901px]:flex-1 min-[901px]:overflow-y-auto">
        {squads.map((squad) => (
          <li key={squad.id}>
            <SquadRow
              squad={squad}
              onJoin={() => joining.requestJoin(squad)}
              isLoading={joining.joiningSquadCode === squad.code}
            />
          </li>
        ))}
      </ul>
    </>
  )
}

/** The empty column: the seats a new Squad of the game starts with, and an invitation to open it. */
function NoOpenSquads({ game }: { readonly game: Game }) {
  const t = useTranslations('games.live')

  return (
    <div className="flex flex-1 flex-col justify-center gap-5.5 px-5 pt-7 pb-2.5 min-[901px]:p-6">
      <EmptySeats count={defaultPlayers(game)} />
      <h2 className="font-hero text-[40px] leading-[1.06] text-balance uppercase">
        {t('emptyTitle')}
      </h2>
      <p className="text-text-2 text-base/[1.55]">{t('emptyDescription')}</p>
    </div>
  )
}

/**
 * The column while a list the cache lacks is read: the places of the Squads the game's read counted, or
 * of the empty column's text, so nothing moves when the list lands.
 */
function LiveSquadsPlaceholder({ game, openSquadCount }: GameLiveSquadsProps) {
  if (openSquadCount === 0) {
    return (
      <div
        aria-hidden="true"
        data-testid="live-squads-placeholder"
        className="invisible flex flex-1"
      >
        <NoOpenSquads game={game} />
      </div>
    )
  }

  return (
    <div aria-hidden="true" data-testid="live-squads-placeholder" className="animate-pulse">
      <div className="px-5 pt-5 pb-4 min-[901px]:px-6">
        <div className="bg-track h-8 w-52" />
      </div>
      {Array.from({ length: Math.min(openSquadCount, PLACEHOLDER_LIMIT) }, (_, index) => (
        <div key={index} className="flex h-31.5 flex-col gap-2 px-5 py-4.25 min-[901px]:px-6">
          <div className="bg-track h-5 w-44" />
          <div className="bg-track h-4 w-32" />
          <div className="bg-track mt-1 h-9 w-39 rounded-full" />
        </div>
      ))}
    </div>
  )
}
