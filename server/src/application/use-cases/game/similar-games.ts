import { GAME_SIMILAR_LIMIT } from '@squadzr/schemas'
import type { SimilarGame, StoredSimilarGame } from '@domain/entities/game.entity'

/** Those with an Open Squad first; each group keeps its order. */
function openSquadsFirst(games: readonly StoredSimilarGame[]): StoredSimilarGame[] {
  return [...games].sort(
    (left, right) => Number(right.openSquadCount > 0) - Number(left.openSquadCount > 0)
  )
}

/**
 * The games a Game Page shows as similar, out of the ones the last Catalog Import
 * ranked: those with an Open Squad move up, and none gets in for its Squad.
 *
 * @param rankedIds the stored ranking, best first.
 * @param found the ranked games that can still be shown, in any order.
 */
export function pickSimilarGames(
  rankedIds: readonly string[],
  found: readonly StoredSimilarGame[]
): SimilarGame[] {
  const byId = new Map(found.map((game) => [game.id, game]))
  const ranked = rankedIds.flatMap((id) => byId.get(id) ?? [])

  return openSquadsFirst(ranked)
    .slice(0, GAME_SIMILAR_LIMIT)
    .map(({ name, slug, coverUrl }) => ({ name, slug, coverUrl }))
}
