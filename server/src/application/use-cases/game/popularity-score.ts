import type { GamePopularitySignals } from '@domain/services/game-catalog-source.interface'

/** The score is this integer range: 0 (no signal) to 10000 (top). */
export const POPULARITY_SCORE_SCALE = 10_000

/** How many places each chart has; the last one is worth half of the first. */
const STEAM_CHART_PLACES = 100
const TWITCH_CHART_PLACES = 500

/** One large streamer can lift a game for a day, so Twitch counts a little less. */
const TWITCH_WEIGHT = 0.9

/** 1 for the first place of a chart, 0.5 for its last one, 0 for a game not on it. */
function chartValue(rank: number | null, places: number): number {
  return rank === null ? 0 : 1 - (0.5 * Math.log(rank)) / Math.log(places)
}

/**
 * How the Playing values compare, 0 to 1: `ln(1 + v / min) / ln(1 + max / min)`
 * over the values above 0, so the distance between games shows.
 */
function playingScale(signals: readonly GamePopularitySignals[]): (value: number | null) => number {
  let min = Infinity
  let max = 0
  for (const { playing } of signals) {
    if (playing === null || playing <= 0) continue
    min = Math.min(min, playing)
    max = Math.max(max, playing)
  }

  return (value) =>
    value === null || value <= 0 ? 0 : Math.log1p(value / min) / Math.log1p(max / min)
}

/**
 * Turns the raw popularity signals of a candidate list into one integer score
 * per game, in the same order: the best of Playing, the Steam chart and the
 * Twitch chart, times 10000. A missing signal is 0.
 */
export function computePopularityScores(signals: readonly GamePopularitySignals[]): number[] {
  const playing = playingScale(signals)

  return signals.map((signal) => {
    const best = Math.max(
      playing(signal.playing),
      chartValue(signal.steamRank, STEAM_CHART_PLACES),
      TWITCH_WEIGHT * chartValue(signal.twitchRank, TWITCH_CHART_PLACES)
    )

    return Math.round(best * POPULARITY_SCORE_SCALE)
  })
}
