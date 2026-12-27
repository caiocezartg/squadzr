/**
 * `GET /api/games/catalog` over a list of games, given most popular first. It filters, orders and cuts
 * the list as the server does, except that a search only keeps the names that contain it, in the order
 * given. Queries and bodies pass the shared schemas, so neither side can drift from the contract.
 */

import {
  gamesCatalogQuerySchema,
  gamesCatalogResponseSchema,
  type CatalogGameDto,
  type GameSquadSize,
} from '@squadzr/schemas'
import { gameLol } from './fixtures'
import { httpOk, onHttp } from './http-router'

/** The largest Squad's range in each filter. */
const SQUAD_SIZES: Record<GameSquadSize, readonly [min: number, max: number]> = {
  '2': [2, 2],
  '3-4': [3, 4],
  '5': [5, 5],
  '6+': [6, Infinity],
}

export function catalogEntry(
  index: number,
  {
    game,
    ...entry
  }: Partial<Omit<CatalogGameDto, 'game'>> & {
    readonly game?: Partial<CatalogGameDto['game']>
  } = {}
): CatalogGameDto {
  return {
    game: {
      ...gameLol,
      id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      name: `Game ${index}`,
      slug: `game-${index}`,
      ...game,
    },
    openSquadCount: 0,
    isCanonicalForSlug: true,
    ...entry,
  }
}

export function registerGamesCatalog(entries: readonly CatalogGameDto[]): void {
  onHttp('GET', '/api/games/catalog', (request) => {
    const query = gamesCatalogQuerySchema.parse(Object.fromEntries(request.query))
    const found = entries.filter(({ game, openSquadCount }) => {
      const [min, max] = query.squadSize ? SQUAD_SIZES[query.squadSize] : [0, Infinity]
      return (
        game.name.toLowerCase().includes((query.search ?? '').toLowerCase()) &&
        (!query.genre || game.genres.some((genre) => genre.slug === query.genre)) &&
        (!query.platform || game.platforms.includes(query.platform)) &&
        (!query.openSquads || openSquadCount > 0) &&
        game.maxPlayers >= min &&
        game.maxPlayers <= max
      )
    })
    if (query.sort === 'name') found.sort((a, b) => a.game.name.localeCompare(b.game.name))
    if (query.sort === 'open-squads') found.sort((a, b) => b.openSquadCount - a.openSquadCount)

    return httpOk(
      gamesCatalogResponseSchema.parse({
        totalGames: entries.length,
        total: found.length,
        games: found.slice(query.offset, query.offset + query.limit),
      })
    )
  })
}
