import { z } from 'zod'

/**
 * The Twitch client-credentials response. Only the token is used and it never
 * leaves the adapter; `expires_in` is validated when present so a malformed
 * response fails the run instead of producing an unusable Authorization header.
 */
export const igdbTokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().int().positive().optional(),
  token_type: z.string().optional(),
})

export type IgdbTokenResponse = z.infer<typeof igdbTokenResponseSchema>

const igdbCoverSchema = z.object({
  image_id: z.string().min(1),
})

const igdbGenreSchema = z.object({
  name: z.string().min(1),
  slug: z.string().min(1),
})

const igdbAlternativeNameSchema = z.object({
  name: z.string().nullable().optional(),
})

const igdbMultiplayerModeSchema = z.object({
  onlinecoopmax: z.number().int().nonnegative().nullable().optional(),
  onlinemax: z.number().int().nonnegative().nullable().optional(),
})

// The detail fields (#230). Everything inside them is optional and nullable too:
// an incomplete entry is skipped by the mapping, not treated as a malformed page.
const igdbInvolvedCompanySchema = z.object({
  developer: z.boolean().nullable().optional(),
  company: z.object({ name: z.string().nullable().optional() }).nullable().optional(),
})

const igdbFacetSchema = z.object({
  slug: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
})

const igdbImageSchema = z.object({
  image_id: z.string().nullable().optional(),
})

const igdbVideoSchema = z.object({
  video_id: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
})

const igdbWebsiteSchema = z.object({
  url: z.string().nullable().optional(),
  type: z.number().int().nullable().optional(),
})

/**
 * One game of a games page. `name`, `slug` and `cover` stay optional because
 * IGDB can omit them: the adapter drops those candidates and counts them, which
 * is a candidate-level decision, not a malformed page.
 */
export const igdbGameSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().nullable().optional(),
  slug: z.string().nullable().optional(),
  cover: igdbCoverSchema.nullable().optional(),
  genres: z.array(igdbGenreSchema).nullable().optional(),
  // Platform ids (not expanded): the adapter keeps the ones the Platform enum maps.
  platforms: z.array(z.number().int().positive()).nullable().optional(),
  // Acronyms, abbreviations and regional titles; the adapter keeps the non-blank names.
  alternative_names: z.array(igdbAlternativeNameSchema).nullable().optional(),
  multiplayer_modes: z.array(igdbMultiplayerModeSchema).nullable().optional(),
  first_release_date: z.number().int().nullable().optional(),
  summary: z.string().nullable().optional(),
  involved_companies: z.array(igdbInvolvedCompanySchema).nullable().optional(),
  game_modes: z.array(igdbFacetSchema).nullable().optional(),
  player_perspectives: z.array(igdbFacetSchema).nullable().optional(),
  screenshots: z.array(igdbImageSchema).nullable().optional(),
  artworks: z.array(igdbImageSchema).nullable().optional(),
  videos: z.array(igdbVideoSchema).nullable().optional(),
  websites: z.array(igdbWebsiteSchema).nullable().optional(),
  // Game ids (not expanded): the import ranks them with the other signals.
  similar_games: z.array(z.number().int().positive()).nullable().optional(),
})

export type IgdbGame = z.infer<typeof igdbGameSchema>

/** The whole page must be an array; a malformed entry fails the run. */
export const igdbGamesPageSchema = z.array(igdbGameSchema)

/**
 * One `popularity_primitives` row. `value` can be a decimal (Playing is an
 * average), so it is not constrained to an integer.
 */
export const igdbPopularityPrimitiveSchema = z.object({
  game_id: z.number().int().positive(),
  popularity_type: z.number().int(),
  value: z.number().nonnegative(),
})

export type IgdbPopularityPrimitive = z.infer<typeof igdbPopularityPrimitiveSchema>

export const igdbPopularityPrimitivesPageSchema = z.array(igdbPopularityPrimitiveSchema)

/** `external_games` rows: the IGDB game a store's id (`uid`) belongs to. */
export const igdbExternalGamesPageSchema = z.array(
  z.object({
    game: z.number().int().positive().optional(),
    uid: z.string().optional(),
  })
)
