import { z } from 'zod'
import { readJson } from '@infrastructure/http/read-json'

/**
 * Steam's most played games of the last days, 100 of them, without a key. Steam
 * does not list it among its public APIs, so it can change without notice.
 */
const STEAM_MOST_PLAYED_URL =
  'https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/'

const steamMostPlayedSchema = z.object({
  response: z.object({
    ranks: z
      .array(z.object({ rank: z.number().int().positive(), appid: z.number().int().positive() }))
      .min(1),
  }),
})

/** One place of Steam's chart. */
export interface SteamChartEntry {
  readonly appId: number
  /** 1 is the most played. */
  readonly rank: number
}

export async function fetchSteamMostPlayed(
  fetchImpl: typeof globalThis.fetch,
  signal: AbortSignal
): Promise<SteamChartEntry[]> {
  const response = await fetchImpl(STEAM_MOST_PLAYED_URL, { signal })
  if (!response.ok) throw new Error(`Steam chart request failed with status ${response.status}`)

  const chart = await readJson(response, steamMostPlayedSchema, 'Steam chart')
  return chart.response.ranks.map(({ appid, rank }) => ({ appId: appid, rank }))
}
