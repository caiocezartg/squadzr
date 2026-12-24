/** IGDB game-mode ids that make a game formable in a Squad. */
const CANDIDATE_GAME_MODES = [2, 3, 5, 6] as const
// 2 Multiplayer, 3 Co-operative, 5 MMO, 6 Battle Royale.

/** IGDB game-type ids that are real games, not DLCs, bundles or editions. */
const CANDIDATE_GAME_TYPES = [0, 4, 8, 9, 10] as const
// 0 Main game, 4 Standalone expansion, 8 Remake, 9 Remaster, 10 Expanded game.

export const IGDB_PAGE_SIZE = 500

/** IGDB theme 42 is "Erotic": those games stay out of the catalog. */
const EXCLUDED_THEME = 42

/** IGDB `popularity_primitives` type 3 is IGDB "Playing". */
export const IGDB_POPULARITY_TYPE_PLAYING = 3

/** IGDB `external_games` source 1 is Steam, whose `uid` is the Steam app id. */
const STEAM_SOURCE = 1

/** Ids per popularity query; each batch is still paged, so extra rows are never cut off. */
export const IGDB_POPULARITY_BATCH_SIZE = 250

const GAME_FIELDS = [
  'id',
  'name',
  'slug',
  'cover.image_id',
  'genres.name',
  'genres.slug',
  'alternative_names.name',
  'platforms',
  'multiplayer_modes.onlinecoopmax',
  'multiplayer_modes.onlinemax',
  'first_release_date',
  // The Game Page details (#230), read in the same query: no request per game.
  'summary',
  'involved_companies.developer',
  'involved_companies.company.name',
  'game_modes.slug',
  'game_modes.name',
  'player_perspectives.slug',
  'player_perspectives.name',
  'screenshots.image_id',
  'artworks.image_id',
  'videos.video_id',
  'videos.name',
  'websites.url',
  'websites.type',
  'similar_games',
].join(',')

export interface GamesPageQueryInput {
  /** Exclusive upper bound of the first release date. */
  readonly releasedBefore: Date
  readonly offset: number
}

function fieldsClause(): string {
  return `fields ${GAME_FIELDS};`
}

/**
 * One page of the candidate query: every filter of the Catalog Import lives
 * here so the IGDB endpoint, not the adapter, narrows the catalog. Every
 * released multiplayer game is a candidate, however few people rated it. A game
 * without any theme passes `themes != (42)`.
 */
export function buildGamesPageQuery(input: GamesPageQueryInput): string {
  const releasedBeforeSeconds = Math.floor(input.releasedBefore.getTime() / 1000)

  return [
    fieldsClause(),
    `where game_modes = (${CANDIDATE_GAME_MODES.join(',')}) & game_type = (${CANDIDATE_GAME_TYPES.join(',')}) & version_parent = null & cover != null & slug != null & first_release_date < ${releasedBeforeSeconds} & themes != (${EXCLUDED_THEME});`,
    `limit ${IGDB_PAGE_SIZE};`,
    `offset ${input.offset};`,
    'sort id asc;',
  ].join(' ')
}

/**
 * Curated games are candidates whatever the other filters:
 * they are fetched explicitly by id and merged into the result afterwards.
 */
export function buildCuratedGamesQuery(igdbIds: readonly number[]): string {
  return [
    fieldsClause(),
    `where id = (${igdbIds.join(',')});`,
    `limit ${IGDB_PAGE_SIZE};`,
    'sort id asc;',
  ].join(' ')
}

/**
 * One page of the Playing rows of up to {@link IGDB_POPULARITY_BATCH_SIZE}
 * games, sorted by id so offsets are stable.
 */
export function buildPopularityPrimitivesQuery(igdbIds: readonly number[], offset = 0): string {
  return [
    'fields game_id,popularity_type,value;',
    `where popularity_type = ${IGDB_POPULARITY_TYPE_PLAYING} & game_id = (${igdbIds.join(',')});`,
    `limit ${IGDB_PAGE_SIZE};`,
    `offset ${offset};`,
    'sort id asc;',
  ].join(' ')
}

/** The IGDB games of these Steam app ids; one app id can have several rows. */
export function buildSteamGamesQuery(appIds: readonly string[]): string {
  return [
    'fields game,uid;',
    `where external_game_source = ${STEAM_SOURCE} & uid = (${appIds.map((id) => `"${id}"`).join(',')});`,
    `limit ${IGDB_PAGE_SIZE};`,
    'sort id asc;',
  ].join(' ')
}
