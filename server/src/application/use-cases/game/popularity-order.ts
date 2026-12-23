import type { Game } from '@domain/entities/game.entity'

type Ranked = Pick<Game, 'id' | 'popularity'>

/**
 * Higher popularity first, then lowest id. It decides which Listed Game owns a
 * shared slug, and orders similar games with an equal score.
 */
export function byPopularityThenId(left: Ranked, right: Ranked): number {
  if (left.popularity !== right.popularity) return right.popularity - left.popularity
  if (left.id === right.id) return 0
  return left.id < right.id ? -1 : 1
}
