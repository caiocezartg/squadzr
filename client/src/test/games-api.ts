/**
 * The games API over a mixed catalog, answered as the server answers it (#210, #211), for the Game
 * Page and sitemap specs.
 *
 * The catalog holds Listed and delisted games, each with a popularity and an optional featured rank.
 * `GET /api/games/popular` keeps the Listed games, ranks them by Open Squads, then featured rank, then
 * popularity, then name and id, and cuts the list at `limit` (8 by default, 1 to 20, else 400), with
 * no `listed` or `popular` flag in the body, as the contract has none. Each entry carries
 * `isCanonicalForSlug`: whether the slug lookup resolves its slug to this game, which an older API
 * omits (`legacy`). `GET /api/games/slug/:slug` answers the Listed game with the slug (the highest
 * popularity, then the lowest id) without that mark, 404 when there is none and 400 for a slug outside
 * the contract, with the game's `details` when the catalog holds them. Every body passes the shared schemas, so a fixture cannot drift from the contract.
 */

import {
  gameBySlugResponseSchema,
  gameSlugParamSchema,
  popularGamesQuerySchema,
  popularGamesResponseSchema,
  type GameDetailsDto,
} from '@squadzr/schemas'
import type { Game } from '@/types'
import { httpError, httpOk, onHttp } from './http-router'
import { gameCs2 } from './fixtures'

export interface CatalogGame {
  readonly game: Game
  readonly listed: boolean
  readonly popularity: number
  /** A Featured Game's place, first at 1; it ranks after Open Squads and before popularity. */
  readonly featuredRank?: number
  readonly openSquadCount?: number
  readonly topTags?: readonly string[]
  /** What an import read from IGDB about the game; absent until one has. */
  readonly details?: GameDetailsDto
}

interface GamesApiOptions {
  /** Answers the whole Listed catalog whatever the `limit`, as a misbehaving API would. */
  readonly ignoreLimit?: boolean
  /** Answers the popular list without `isCanonicalForSlug`, as the API did before #211. */
  readonly legacy?: boolean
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

/** Every detail an import can read for a game: six images, a trailer, both links and two similar games. */
export const FULL_DETAILS: GameDetailsDto = {
  summary: 'The first paragraph of the summary.\nThe second one.\n\nThe third one.',
  releaseDate: '2023-09-27',
  developers: ['Valve', 'Hidden Path'],
  gameModes: [
    { slug: 'multiplayer', name: 'Multiplayer' },
    { slug: 'co-operative', name: 'Co-operative' },
    { slug: 'hot-seat', name: 'Hot seat' },
  ],
  perspectives: [{ slug: 'first-person', name: 'First person' }],
  screenshots: Array.from({ length: 6 }, (_, index) => ({
    url: `https://images.squadzr.test/large/${index + 1}.jpg`,
    thumbUrl: `https://images.squadzr.test/small/${index + 1}.jpg`,
  })),
  trailerVideoId: 'abcdefghijk',
  links: {
    officialSite: 'https://www.counter-strike.net',
    steam: 'https://store.steampowered.com/app/730',
  },
  similarGames: [
    { name: 'Valorant', slug: 'valorant', coverUrl: 'https://images.squadzr.test/valorant.jpg' },
    { name: 'Stardew', slug: 'stardew-valley', coverUrl: 'https://images.squadzr.test/sv.jpg' },
  ],
}

/** The ten Featured fillers that complete the popular list: `game-01` to `game-10`. */
const FILLER_GAMES = Array.from({ length: 10 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0')
  return catalogGame(
    100 + index,
    { slug: `game-${number}`, name: `Game ${number}` },
    { listed: true, popularity: 90 - index, featuredRank: 9 + index }
  )
})

/**
 * A catalog with every case the sitemap, the landing and the Game Pages must tell apart. The first 20
 * Listed games by rank are the popular list:
 * - League Duplicate (two Open Squads) and CS2 (one, with every detail) lead it;
 * - League of Legends (Featured) shares League Duplicate's slug and owns it, by popularity;
 * - Valorant (few details) owns its slug over a second Featured Listed entry that shares it;
 * - Apex Legends (Featured) shares its slug with Apex Duplicate, which owns it by popularity but,
 *   neither Featured nor with an Open Squad, ranks 21st, outside the list;
 * - four slugs outside the contract (IGDB's `$`, a query, uppercase, spaces the trim would drop) and
 *   ten Featured fillers.
 * Stardew Valley, Community Game (no platform, no genre, one size) and the long-named game are Listed
 * below them; Paladins and the retired game are delisted, however popular.
 */
export const MIXED_CATALOG: readonly CatalogGame[] = [
  catalogGame(
    1,
    { slug: 'counter-strike-2', name: 'Counter-Strike 2', minPlayers: 2, maxPlayers: 5 },
    { listed: true, popularity: 100, openSquadCount: 1, details: FULL_DETAILS }
  ),
  catalogGame(
    8,
    { slug: 'league-of-legends', name: 'League Duplicate' },
    { listed: true, popularity: 1, openSquadCount: 2 }
  ),
  catalogGame(
    9,
    { slug: 'league-of-legends', name: 'League of Legends' },
    { listed: true, popularity: 300, featuredRank: 1 }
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
    {
      listed: true,
      popularity: 99,
      featuredRank: 2,
      // An import that found next to nothing: one image, one mode, no trailer, no link.
      details: {
        summary: null,
        releaseDate: null,
        developers: [],
        gameModes: [{ slug: 'multiplayer', name: 'Multiplayer' }],
        perspectives: [],
        screenshots: FULL_DETAILS.screenshots.slice(0, 1),
        trailerVideoId: null,
        links: { officialSite: null, steam: null },
        similarGames: [],
      },
    }
  ),
  catalogGame(
    3,
    { slug: 'valorant', name: 'Valorant (older entry)' },
    { listed: true, popularity: 50, featuredRank: 3 }
  ),
  catalogGame(
    10,
    { slug: 'apex-legends', name: 'Apex Legends' },
    { listed: true, popularity: 20, featuredRank: 4 }
  ),
  catalogGame(
    4,
    { slug: 'warioware-inc-dot-mega-microgame$', name: 'WarioWare, Inc.: Mega Microgame$!' },
    { listed: true, popularity: 98, featuredRank: 5 }
  ),
  catalogGame(
    5,
    { slug: 'valorant?ref=x', name: 'Query Game' },
    { listed: true, popularity: 97, featuredRank: 6 }
  ),
  catalogGame(
    6,
    { slug: 'League-Of-Legends', name: 'Uppercase Game' },
    { listed: true, popularity: 96, featuredRank: 7 }
  ),
  catalogGame(
    7,
    { slug: ' dota-2 ', name: 'Spaced Game' },
    { listed: true, popularity: 95, featuredRank: 8 }
  ),
  ...FILLER_GAMES,
  catalogGame(
    11,
    { slug: 'apex-legends', name: 'Apex Duplicate' },
    { listed: true, popularity: 400 }
  ),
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

/**
 * The Game Pages the popular list of `MIXED_CATALOG` makes indexable, in its order: CS2, League of
 * Legends (not League Duplicate, ranked above it), Valorant and the fillers. Apex Legends gives none:
 * the game that owns its slug is outside the list.
 */
export const MIXED_CATALOG_INDEXABLE_SLUGS = [
  'counter-strike-2',
  'league-of-legends',
  'valorant',
  ...FILLER_GAMES.map(({ game }) => game.slug),
]

function byRank(left: CatalogGame, right: CatalogGame): number {
  return (
    (right.openSquadCount ?? 0) - (left.openSquadCount ?? 0) ||
    (left.featuredRank ?? Number.MAX_SAFE_INTEGER) -
      (right.featuredRank ?? Number.MAX_SAFE_INTEGER) ||
    right.popularity - left.popularity ||
    left.game.name.localeCompare(right.game.name) ||
    left.game.id.localeCompare(right.game.id)
  )
}

/** The slug lookup's order among Listed games that share a slug: popularity, then the lowest id. */
function bySlugOwnership(left: CatalogGame, right: CatalogGame): number {
  return right.popularity - left.popularity || left.game.id.localeCompare(right.game.id)
}

function slugOwner(listed: readonly CatalogGame[], slug: string): CatalogGame | undefined {
  return listed.filter((entry) => entry.game.slug === slug).sort(bySlugOwnership)[0]
}

function popularEntry({ game, openSquadCount = 0, topTags = [] }: CatalogGame) {
  return { game, openSquadCount, topTags: [...topTags] }
}

/** Answers the games routes from `catalog`, as the API would. */
export function installGamesApi(
  catalog: readonly CatalogGame[],
  { ignoreLimit = false, legacy = false }: GamesApiOptions = {}
): void {
  const listed = catalog.filter((entry) => entry.listed)

  onHttp('GET', '/api/games/popular', ({ query }) => {
    const parsed = popularGamesQuerySchema.safeParse(Object.fromEntries(query))
    if (!parsed.success) {
      return httpError(400, { error: 'VALIDATION_ERROR', message: 'querystring/limit' })
    }
    const ranked = [...listed].sort(byRank)
    const games = (ignoreLimit ? ranked : ranked.slice(0, parsed.data.limit)).map((entry) =>
      legacy
        ? popularEntry(entry)
        : {
            ...popularEntry(entry),
            isCanonicalForSlug: slugOwner(listed, entry.game.slug) === entry,
          }
    )
    return httpOk(popularGamesResponseSchema.parse({ totalGames: listed.length, games }))
  })

  onHttp('GET', '/api/games/slug/:slug', ({ params }) => {
    const parsed = gameSlugParamSchema.safeParse({ slug: decodeURIComponent(params.slug ?? '') })
    if (!parsed.success) {
      return httpError(400, { error: 'VALIDATION_ERROR', message: 'params/slug' })
    }
    const owner = slugOwner(listed, parsed.data.slug)
    if (!owner) {
      return httpError(404, {
        error: 'GAME_NOT_FOUND',
        message: `Game "${parsed.data.slug}" not found`,
      })
    }
    return httpOk(
      gameBySlugResponseSchema.parse({ game: popularEntry(owner), details: owner.details })
    )
  })
}
