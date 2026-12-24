import { z } from 'zod'
import { readJson } from '@infrastructure/http/read-json'

/** The games with the most viewers on Twitch right now, most watched first. */
const TWITCH_TOP_GAMES_URL = 'https://api.twitch.tv/helix/games/top'

/** The most one page holds. */
const PAGE_SIZE = 100

/** How far down the chart the import reads. */
const PLACES_READ = 500

const twitchTopGamesPageSchema = z.object({
  // `igdb_id` is empty for a category that is no game on IGDB ("Just Chatting").
  data: z.array(z.object({ igdb_id: z.string() })),
  pagination: z.object({ cursor: z.string().optional() }).optional(),
})

/** One game of Twitch's chart that IGDB knows. */
export interface TwitchTopGame {
  readonly igdbId: number
  /** Its place on the chart, 1 first; categories without an IGDB id keep theirs. */
  readonly rank: number
}

/**
 * The first 500 places of Twitch's top games.
 *
 * @param get one authenticated read of the Twitch API.
 */
export async function fetchTwitchTopGames(
  get: (url: string) => Promise<Response>
): Promise<TwitchTopGame[]> {
  const games: TwitchTopGame[] = []
  let cursor: string | undefined
  let places = 0

  do {
    const url = new URL(TWITCH_TOP_GAMES_URL)
    url.searchParams.set('first', String(PAGE_SIZE))
    if (cursor) url.searchParams.set('after', cursor)

    const page = await readJson(await get(url.href), twitchTopGamesPageSchema, 'Twitch top games')
    for (const { igdb_id } of page.data) {
      places += 1
      const igdbId = Number(igdb_id)
      if (Number.isInteger(igdbId) && igdbId > 0) games.push({ igdbId, rank: places })
    }
    cursor = page.data.length > 0 ? page.pagination?.cursor : undefined
  } while (cursor && places < PLACES_READ)

  if (places === 0) throw new Error('Twitch top games came back empty')
  return games.filter((game) => game.rank <= PLACES_READ)
}
