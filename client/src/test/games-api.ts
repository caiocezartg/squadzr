/**
 * The games API over a mixed catalog, answered as the server answers it (#210), for the Game Page and
 * sitemap specs.
 *
 * The catalog holds Listed and delisted games, each with a popularity. `GET /api/games/popular`
 * keeps the Listed games, ranks them by Open Squads, then popularity, then name and id, and cuts the
 * list at `limit` (8 by default, 1 to 20, else 400), with no `listed` or `popular` flag in the body,
 * as the contract has none. `GET /api/games/slug/:slug` answers the Listed game with the slug (the
 * highest popularity, then the lowest id), 404 when there is none and 400 for a slug outside the
 * contract. Every body passes the shared schemas, so a fixture cannot drift from the contract.
 */

import {
  gameBySlugResponseSchema,
  gameSlugParamSchema,
  popularGamesQuerySchema,
  popularGamesResponseSchema,
} from '@squadzr/schemas'
import type { Game } from '@/types'
import { httpError, httpOk, onHttp } from './http-router'
import { gameCs2 } from './fixtures'

export interface CatalogGame {
  readonly game: Game
  readonly listed: boolean
  readonly popularity: number
  readonly openSquadCount?: number
  readonly topTags?: readonly string[]
}

interface GamesApiOptions {
  /** Answers the whole Listed catalog whatever the `limit`, as a misbehaving API would. */
  readonly ignoreLimit?: boolean
}

/** A Listed or delisted game of the catalog, built from the CS2 fixture with its own id, slug and name. */
export function catalogGame(
  index: number,
  overrides: Partial<Game> & Pick<Game, 'slug' | 'name'>,
  entry: Omit<CatalogGame, 'game'> = { listed: true, popularity: 0 }
): CatalogGame {
  const id = `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
  return { ...entry, game: { ...gameCs2, id, ...overrides } }
}

/** The thirteen Listed games that fill the popular list behind the named ones: `game-01` to `game-13`. */
const FILLER_GAMES = Array.from({ length: 13 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0')
  return catalogGame(
    100 + index,
    { slug: `game-${number}`, name: `Game ${number}` },
    {
      listed: true,
      popularity: 90 - index,
    }
  )
})

/**
 * A catalog with every case the sitemap and the Game Pages must tell apart. The first 20 Listed
 * games by rank are the popular list: CS2 (an Open Squad, tags), Valorant and a second Listed game
 * that shares its slug, four slugs outside the contract (IGDB's `$`, a query, uppercase, spaces the
 * trim would drop) and thirteen fillers. Stardew Valley, Community Game (no platform, no genre, one
 * size) and the long-named game are Listed but rank below them; Paladins and the retired game are
 * delisted, however popular.
 */
export const MIXED_CATALOG: readonly CatalogGame[] = [
  catalogGame(
    1,
    { slug: 'counter-strike-2', name: 'Counter-Strike 2', minPlayers: 2, maxPlayers: 5 },
    { listed: true, popularity: 100, openSquadCount: 1, topTags: ['casual', 'chill', 'ranked'] }
  ),
  catalogGame(
    2,
    {
      slug: 'valorant',
      name: 'Valorant',
      minPlayers: 2,
      maxPlayers: 5,
      genres: [
        { slug: 'shooter', name: 'Shooter' },
        { slug: 'tactical', name: 'Tactical' },
      ],
    },
    { listed: true, popularity: 99 }
  ),
  catalogGame(
    3,
    { slug: 'valorant', name: 'Valorant (older entry)' },
    { listed: true, popularity: 50 }
  ),
  catalogGame(
    4,
    { slug: 'warioware-inc-dot-mega-microgame$', name: 'WarioWare, Inc.: Mega Microgame$!' },
    { listed: true, popularity: 98 }
  ),
  catalogGame(5, { slug: 'valorant?ref=x', name: 'Query Game' }, { listed: true, popularity: 97 }),
  catalogGame(
    6,
    { slug: 'League-Of-Legends', name: 'Uppercase Game' },
    { listed: true, popularity: 96 }
  ),
  catalogGame(7, { slug: ' dota-2 ', name: 'Spaced Game' }, { listed: true, popularity: 95 }),
  ...FILLER_GAMES,
  catalogGame(
    20,
    { slug: 'stardew-valley', name: 'Stardew Valley', minPlayers: 2, maxPlayers: 4 },
    { listed: true, popularity: 10 }
  ),
  catalogGame(
    21,
    {
      slug: 'community-game',
      name: 'Community Game',
      genres: [],
      platforms: [],
      minPlayers: 2,
      maxPlayers: 2,
    },
    { listed: true, popularity: 5 }
  ),
  catalogGame(
    22,
    {
      slug: 'long-game',
      name: 'An Unusually Long Game Name for Testing the Formatting of Titles Across Smaller Devices',
      genres: [],
      platforms: [],
      minPlayers: 2,
      maxPlayers: 2,
    },
    { listed: true, popularity: 4 }
  ),
  catalogGame(30, { slug: 'paladins', name: 'Paladins' }, { listed: false, popularity: 1000 }),
  catalogGame(
    31,
    { slug: 'retired-game', name: 'Retired Game' },
    { listed: false, popularity: 999 }
  ),
]

/** The Game Pages the popular list of `MIXED_CATALOG` makes indexable, in its order. */
export const MIXED_CATALOG_INDEXABLE_SLUGS = [
  'counter-strike-2',
  'valorant',
  ...FILLER_GAMES.map(({ game }) => game.slug),
]

function byRank(left: CatalogGame, right: CatalogGame): number {
  return (
    (right.openSquadCount ?? 0) - (left.openSquadCount ?? 0) ||
    right.popularity - left.popularity ||
    left.game.name.localeCompare(right.game.name) ||
    left.game.id.localeCompare(right.game.id)
  )
}

function popularEntry({ game, openSquadCount = 0, topTags = [] }: CatalogGame) {
  return { game, openSquadCount, topTags: [...topTags] }
}

/** Answers the games routes from `catalog`, as the API would. */
export function installGamesApi(
  catalog: readonly CatalogGame[],
  { ignoreLimit = false }: GamesApiOptions = {}
): void {
  const listed = catalog.filter((entry) => entry.listed)

  onHttp('GET', '/api/games/popular', ({ query }) => {
    const parsed = popularGamesQuerySchema.safeParse(Object.fromEntries(query))
    if (!parsed.success) {
      return httpError(400, { error: 'VALIDATION_ERROR', message: 'querystring/limit' })
    }
    const ranked = [...listed].sort(byRank)
    const games = (ignoreLimit ? ranked : ranked.slice(0, parsed.data.limit)).map(popularEntry)
    return httpOk(popularGamesResponseSchema.parse({ totalGames: listed.length, games }))
  })

  onHttp('GET', '/api/games/slug/:slug', ({ params }) => {
    const parsed = gameSlugParamSchema.safeParse({ slug: decodeURIComponent(params.slug ?? '') })
    if (!parsed.success) {
      return httpError(400, { error: 'VALIDATION_ERROR', message: 'params/slug' })
    }
    const [match] = listed
      .filter((entry) => entry.game.slug === parsed.data.slug)
      .sort(
        (left, right) =>
          right.popularity - left.popularity || left.game.id.localeCompare(right.game.id)
      )
    if (!match) {
      return httpError(404, {
        error: 'GAME_NOT_FOUND',
        message: `Game "${parsed.data.slug}" not found`,
      })
    }
    return httpOk(gameBySlugResponseSchema.parse({ game: popularEntry(match) }))
  })
}
