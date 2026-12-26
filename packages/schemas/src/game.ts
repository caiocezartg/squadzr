import { z } from 'zod'
import { isoDateTimeSchema } from './date'
import { platformSchema } from './platform'

export const gameGenreSchema = z.object({
  slug: z.string(),
  name: z.string(),
})

export type GameGenreDto = z.infer<typeof gameGenreSchema>

export const gameSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  genres: z.array(gameGenreSchema),
  // Platforms the Game can be played on, in display order. Empty when the import
  // found none of the supported ones; such a Game's Squads carry no platform.
  platforms: z.array(platformSchema),
  coverUrl: z.url(),
  coverThumbUrl: z.url(),
  minPlayers: z.number().int(),
  maxPlayers: z.number().int(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  // The year of the release date, which tells same-name Games apart. Only
  // `GET /api/games` and `GET /api/games/catalog` send it, and only for a Game the
  // catalog has a date for.
  releaseYear: z.number().int().optional(),
})

export type GameDto = z.infer<typeof gameSchema>

// Game summary carried by every Squad: enough to render the game next to it
// without a second read. `aliases` are the Game's nicknames and acronyms exactly
// as the catalog stores them, already normalized (`normalizeSearchText`), so the
// board's search finds "lol" or "cs2" without asking the catalog.
export const gameSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  genres: z.array(gameGenreSchema),
  aliases: z.array(z.string()),
  coverUrl: z.url(),
  coverThumbUrl: z.url(),
})

export type GameSummaryDto = z.infer<typeof gameSummarySchema>

export const gameIdParamSchema = z.object({ id: z.string().uuid() })

export const GAME_SLUG_MAX_LENGTH = 100

// Public game-page slug parameter: trimmed, lowercase ASCII letters, digits and
// hyphens, 1 to 100 characters. Anything else answers 400.
export const gameSlugParamSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1)
    .max(GAME_SLUG_MAX_LENGTH)
    .regex(/^[a-z0-9-]+$/),
})

export type GameSlugParam = z.infer<typeof gameSlugParamSchema>

// The longest search term the API accepts, after the trim. The client limits its
// search field to the same length, so a paste never reaches the API as a 400.
export const GAME_SEARCH_MAX_LENGTH = 100

// Game search query: a trimmed term and a page of Listed Games. An empty
// `search` behaves like no search; Fastify delivers query values as strings.
export const gamesQuerySchema = z.object({
  search: z.string().trim().max(GAME_SEARCH_MAX_LENGTH).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export type GamesQuery = z.infer<typeof gamesQuerySchema>

// Popular games query: the landing asks for a page of the games with the most
// Open Squads. Fastify delivers query values as strings.
export const popularGamesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(8),
})

// One entry of the landing's popular games list: the Game and how many Open
// Squads it has right now.
export const popularGameSchema = z.object({
  game: gameSchema,
  openSquadCount: z.number().int().nonnegative(),
  // No page reads this. The API still sends it because the site deployed before
  // this change rejects an answer without it; the next deploy removes it.
  topTags: z.array(z.string()).max(3).optional(),
  // The popular list can rank a different Game above the one its slug resolves
  // to. The slug endpoint itself and older servers omit this field.
  isCanonicalForSlug: z.boolean().optional(),
})

export type PopularGameDto = z.infer<typeof popularGameSchema>

export const popularGamesResponseSchema = z.object({
  totalGames: z.number().int().nonnegative(),
  games: z.array(popularGameSchema),
})

export type PopularGamesResponse = z.infer<typeof popularGamesResponseSchema>

// How many people the Game's Squad holds, read from its `maxPlayers`.
export const GAME_SQUAD_SIZES = ['2', '3-4', '5', '6+'] as const

export const gameSquadSizeSchema = z.enum(GAME_SQUAD_SIZES)

export type GameSquadSize = z.infer<typeof gameSquadSizeSchema>

// `popular` is by popularity and `open-squads` by Open Squads, both highest first;
// `name` is A to Z, ignoring case and accents.
export const GAMES_CATALOG_SORTS = ['popular', 'open-squads', 'name'] as const

export const gamesCatalogSortSchema = z.enum(GAMES_CATALOG_SORTS)

export type GamesCatalogSort = z.infer<typeof gamesCatalogSortSchema>

export const GAMES_CATALOG_MAX_LIMIT = 48

// Coercion alone reads "" as 0 and "0x10" as 16.
const digitsSchema = z.string().regex(/^\d+$/).transform(Number)

// Games catalog query: a page of Listed Games. A Game must pass every filter and
// the search. Without `sort`, a usable search ranks by relevance and anything else
// by popularity. A genre no Game has is valid and matches nothing. Fastify delivers
// query values as strings.
export const gamesCatalogQuerySchema = z.object({
  search: z.string().trim().max(GAME_SEARCH_MAX_LENGTH).optional(),
  genre: z
    .string()
    .max(GAME_SLUG_MAX_LENGTH)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  platform: platformSchema.optional(),
  squadSize: gameSquadSizeSchema.optional(),
  openSquads: z.literal('true').optional(),
  sort: gamesCatalogSortSchema.optional(),
  offset: digitsSchema.pipe(z.number().int().min(0)).default(0),
  limit: digitsSchema.pipe(z.number().int().min(1).max(GAMES_CATALOG_MAX_LIMIT)).default(24),
})

export type GamesCatalogQuery = z.infer<typeof gamesCatalogQuerySchema>

export const catalogGameSchema = z.object({
  game: gameSchema,
  openSquadCount: z.number().int().nonnegative(),
  // Whether the Game's slug resolves to this Game, among the Listed Games sharing it.
  isCanonicalForSlug: z.boolean(),
})

export type CatalogGameDto = z.infer<typeof catalogGameSchema>

export const gamesCatalogResponseSchema = z.object({
  // Every Listed Game.
  totalGames: z.number().int().nonnegative(),
  // The Games that match the search and the filters, on every page.
  total: z.number().int().nonnegative(),
  games: z.array(catalogGameSchema),
})

export type GamesCatalogResponse = z.infer<typeof gamesCatalogResponseSchema>

export const gamesResponseSchema = z.object({ games: z.array(gameSchema) })

export type GamesResponse = z.infer<typeof gamesResponseSchema>

export const gameResponseSchema = z.object({ game: gameSchema })

export const GAME_SCREENSHOT_LIMIT = 8
export const GAME_SIMILAR_LIMIT = 5

// The shape of a YouTube video id, the only external id a trailer is embedded by.
export const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/

// External links are rendered as anchors, so nothing but `https:` passes.
const httpsUrlSchema = z.url({ protocol: /^https$/ })

export const gameScreenshotSchema = z.object({ url: z.url(), thumbUrl: z.url() })

export type GameScreenshotDto = z.infer<typeof gameScreenshotSchema>

export const similarGameSchema = z.object({ name: z.string(), slug: z.string(), coverUrl: z.url() })

export type SimilarGameDto = z.infer<typeof similarGameSchema>

// What the Game Page presents about a Game, as the Catalog Import read it from
// IGDB. Texts stay in English; game modes and perspectives are translated by slug.
export const gameDetailsSchema = z.object({
  summary: z.string().nullable(),
  // A calendar date in UTC, `YYYY-MM-DD`.
  releaseDate: z.iso.date().nullable(),
  developers: z.array(z.string()),
  gameModes: z.array(gameGenreSchema),
  perspectives: z.array(gameGenreSchema),
  screenshots: z.array(gameScreenshotSchema).max(GAME_SCREENSHOT_LIMIT),
  trailerVideoId: z.string().regex(YOUTUBE_VIDEO_ID_PATTERN).nullable(),
  links: z.object({ officialSite: httpsUrlSchema.nullable(), steam: httpsUrlSchema.nullable() }),
  similarGames: z.array(similarGameSchema).max(GAME_SIMILAR_LIMIT),
})

export type GameDetailsDto = z.infer<typeof gameDetailsSchema>

// `details` is absent for a Game no import has detailed yet, and older servers
// never send it.
export const gameBySlugResponseSchema = z.object({
  game: popularGameSchema,
  details: gameDetailsSchema.optional(),
})

export type GameBySlugResponse = z.infer<typeof gameBySlugResponseSchema>
