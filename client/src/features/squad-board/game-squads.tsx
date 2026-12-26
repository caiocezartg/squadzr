'use client'

import { Suspense, type ReactNode } from 'react'
import type { PublicSquad } from '@/types'
import { BoardErrorBoundary } from './board-error-boundary'
import { BoardLoadError } from './board-load-error'
import { useLiveSquadBoard } from './use-live-squad-board'
import { useSquadBoardSquads } from './use-squad-board-data'

interface GameSquadsProps {
  readonly gameId: string
  readonly fallback: ReactNode
  /** Draws the game's Open Squads, newest first, as the board sorts them. */
  readonly children: (squads: readonly PublicSquad[]) => ReactNode
}

/**
 * The board's live list for one Game (Game Page). Separate from `page` so that JavaScript does not
 * carry the board.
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
