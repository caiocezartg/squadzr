import { readJson } from '@infrastructure/http/read-json'
import type { IgdbClient } from '@infrastructure/igdb/igdb-client'
import { buildSteamGamesQuery } from '@infrastructure/igdb/igdb-queries'
import { igdbExternalGamesPageSchema } from '@infrastructure/igdb/igdb.schemas'
import { fetchSteamMostPlayed } from '@infrastructure/steam/steam-chart'
import { fetchTwitchTopGames } from '@infrastructure/twitch/twitch-top-games'

const IGDB_EXTERNAL_GAMES_URL = 'https://api.igdb.com/v4/external_games'

/** A chart that has not answered by then is left out, so it never holds a run up. */
const CHART_TIMEOUT_MS = 30_000

export type PopularityChart = 'steam' | 'twitch'

export type ChartFailureListener = (chart: PopularityChart, error: unknown) => void

/** Each game's best place on each chart, by IGDB id. */
export interface ChartRanks {
  readonly steam: ReadonlyMap<number, number>
  readonly twitch: ReadonlyMap<number, number>
}

export interface ChartRanksInput {
  readonly client: IgdbClient
  readonly accessToken: string
  /** Reads Steam, which takes no credentials. */
  readonly fetch: typeof globalThis.fetch
  readonly onFailure: ChartFailureListener
}

/** Keeps the best (lowest) place of a game. */
function keepBest(ranks: Map<number, number>, igdbId: number, rank: number): void {
  ranks.set(igdbId, Math.min(rank, ranks.get(igdbId) ?? rank))
}

/** Steam's chart, with its app ids turned into IGDB ids by IGDB's external games. */
async function readSteamRanks({ client, accessToken, fetch }: ChartRanksInput) {
  const chart = await fetchSteamMostPlayed(fetch, AbortSignal.timeout(CHART_TIMEOUT_MS))
  const rankByAppId = new Map(chart.map(({ appId, rank }) => [String(appId), rank]))
  const response = await client.query(
    IGDB_EXTERNAL_GAMES_URL,
    accessToken,
    buildSteamGamesQuery([...rankByAppId.keys()]),
    AbortSignal.timeout(CHART_TIMEOUT_MS)
  )
  const rows = await readJson(response, igdbExternalGamesPageSchema, 'IGDB external games page')

  const ranks = new Map<number, number>()
  for (const { game, uid } of rows) {
    const rank = uid === undefined ? undefined : rankByAppId.get(uid)
    if (game !== undefined && rank !== undefined) keepBest(ranks, game, rank)
  }
  return ranks
}

/** Twitch's top games, which carry their IGDB id. */
async function readTwitchRanks({ client, accessToken }: ChartRanksInput) {
  const signal = AbortSignal.timeout(CHART_TIMEOUT_MS)
  const top = await fetchTwitchTopGames((url) => client.get(url, accessToken, signal))

  const ranks = new Map<number, number>()
  for (const { igdbId, rank } of top) keepBest(ranks, igdbId, rank)
  return ranks
}

/**
 * A chart that cannot be read, or that answers without any IGDB game, counts as
 * failed and leaves no ranks: a run never fails because of one.
 */
async function readChart(
  chart: PopularityChart,
  read: () => Promise<Map<number, number>>,
  onFailure: ChartFailureListener
): Promise<Map<number, number>> {
  try {
    const ranks = await read()
    if (ranks.size === 0) throw new Error(`The ${chart} chart answered without any IGDB game`)
    return ranks
  } catch (error) {
    onFailure(chart, error)
    return new Map()
  }
}

/** The charts are read one after the other: the client paces one request at a time. */
export async function fetchChartRanks(input: ChartRanksInput): Promise<ChartRanks> {
  const steam = await readChart('steam', () => readSteamRanks(input), input.onFailure)
  const twitch = await readChart('twitch', () => readTwitchRanks(input), input.onFailure)

  return { steam, twitch }
}
