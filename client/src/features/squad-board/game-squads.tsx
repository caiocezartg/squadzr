'use client'

import { Suspense, type ReactNode } from 'react'
import type { PublicSquad } from '@/types'
import { BoardErrorBoundary } from './board-error-boundary'
import { BoardLoadError } from './board-load-error'
import { useLiveSquadBoard } from './use-live-squad-board'
import { useSquadBoardSquads } from './use-squad-board-data'

interface GameSquadsProps {
  readonly gameId: string
  /** Shown while a list the cache lacks is read. */
  readonly fallback: ReactNode
  /** Draws the game's Open Squads, newest first, as the board sorts them. */
  readonly children: (squads: readonly PublicSquad[]) => ReactNode
}

/**
 * Public entry point of the board's live list for one game, for a page that is not the board (the Game
 * Page). It reads the board's own cache entry and follows the board's own realtime channel, so a Squad
 * that opens, fills a seat, becomes Ready or closes shows here as it does there. A failed read shows the
 * board's inline error, with its retry, in place of the list. It is apart from the `page` entry so the
 * Game Page's JavaScript does not carry the board.
 */
export function GameSquads({ gameId, fallback, children }: GameSquadsProps) {
  const { baseline, attempt, retry } = useLiveSquadBoard()

  return (
    <BoardErrorBoundary
      key={attempt}
      fallback={
        <div className="px-5 py-6 min-[901px]:px-6">
          <BoardLoadError onRetry={retry} />
        </div>
      }
    >
      <Suspense fallback={fallback}>
        <GameSquadList gameId={gameId} baseline={baseline}>
          {children}
        </GameSquadList>
      </Suspense>
    </BoardErrorBoundary>
  )
}

function GameSquadList({
  gameId,
  baseline,
  children,
}: Pick<GameSquadsProps, 'gameId' | 'children'> & { readonly baseline: number }) {
  return children(squadsOfGame(useSquadBoardSquads(baseline), gameId))
}

function squadsOfGame(squads: readonly PublicSquad[], gameId: string): readonly PublicSquad[] {
  return squads
    .filter((squad) => squad.game.id === gameId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}
