import type { GameSquadSize, GamesCatalogSort } from '@squadzr/schemas'
import { and, asc, desc, eq, gte, inArray, sql, type SQL } from 'drizzle-orm'
import type { FindCatalogPageInput } from '@domain/repositories/game.repository'
import { SEARCH_TEXT_SEPARATOR } from '@domain/services/search-text'
import { games } from '@infrastructure/database/schema/games'

const SQUAD_SIZE_CONDITIONS: Record<GameSquadSize, SQL> = {
  '2': eq(games.maxPlayers, 2),
  '3-4': inArray(games.maxPlayers, [3, 4]),
  '5': eq(games.maxPlayers, 5),
  '6+': gte(games.maxPlayers, 6),
}

/** The filters that read the Game's own row: genre, platform and Squad size. */
export function catalogFilters({
  genre,
  platform,
  squadSize,
}: Pick<FindCatalogPageInput, 'genre' | 'platform' | 'squadSize'>): SQL | undefined {
  return and(
    genre === undefined
      ? undefined
      : sql`${games.genres} @> ${JSON.stringify([{ slug: genre }])}::jsonb`,
    platform === undefined ? undefined : sql`${platform} = ANY(${games.platforms})`,
    squadSize === undefined ? undefined : SQUAD_SIZE_CONDITIONS[squadSize]
  )
}

/**
 * The Game's name as the search text holds it: without case, accents or punctuation. "C"
 * compares it the same way on every server, whatever the database's own collation.
 */
const foldedName = sql`split_part(${games.searchText}, ${SEARCH_TEXT_SEPARATOR}, 1) COLLATE "C"`

/**
 * The catalog's order. `relevance` is the search ranking, empty without a usable term; it
 * applies only when no `sort` was asked for.
 */
export function catalogOrder(
  sort: GamesCatalogSort | undefined,
  relevance: readonly SQL[],
  openSquadCount: SQL
): SQL[] {
  const byPopularity = desc(games.popularity)
  const leading: Record<GamesCatalogSort, SQL[]> = {
    popular: [byPopularity],
    'open-squads': [desc(openSquadCount), byPopularity],
    name: [asc(foldedName)],
  }

  return [
    ...(sort === undefined ? [...relevance, byPopularity] : leading[sort]),
    // No two Games share the id, so a page boundary never splits a tie.
    asc(games.name),
    asc(games.id),
  ]
}
