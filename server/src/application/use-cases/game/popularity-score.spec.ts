import { describe, expect, it } from 'vitest'
import type { GamePopularitySignals } from '@domain/services/game-catalog-source.interface'
import { computePopularityScores } from './popularity-score'

function signals(overrides: Partial<GamePopularitySignals> = {}): GamePopularitySignals {
  return { playing: null, steamRank: null, twitchRank: null, ...overrides }
}

describe('computePopularityScores', () => {
  describe('the Playing signal', () => {
    it('scales it by ln(1 + v / min) over ln(1 + max / min)', () => {
      expect(
        computePopularityScores([
          signals({ playing: 0.001 }),
          signals({ playing: 0.01 }),
          signals({ playing: 0.1 }),
        ])
      ).toEqual([
        Math.round((Math.log(2) / Math.log(101)) * 10_000),
        Math.round((Math.log(11) / Math.log(101)) * 10_000),
        10_000,
      ])
    })

    it('keeps the distance between games instead of ranking them', () => {
      const [far, near, top] = computePopularityScores([
        signals({ playing: 1 }),
        signals({ playing: 900 }),
        signals({ playing: 1000 }),
      ])

      expect(top! - near!).toBeLessThan(200)
      expect(near! - far!).toBeGreaterThan(8000)
    })

    it('counts only the values above 0, and scores the rest 0', () => {
      expect(
        computePopularityScores([
          signals({ playing: 0 }),
          signals({ playing: 2 }),
          signals({ playing: 6 }),
        ])
      ).toEqual([0, Math.round((Math.log(2) / Math.log(4)) * 10_000), 10_000])
    })

    it('scores the only value there is 10000', () => {
      expect(computePopularityScores([signals({ playing: 0.0001 })])).toEqual([10_000])
    })
  })

  describe('the Steam chart', () => {
    it('gives 1 - 0.5 * ln(rank) / ln(100): 10000 at the top, 5000 at the last place', () => {
      expect(
        computePopularityScores([
          signals({ steamRank: 1 }),
          signals({ steamRank: 10 }),
          signals({ steamRank: 100 }),
        ])
      ).toEqual([10_000, 7500, 5000])
    })
  })

  describe('the Twitch chart', () => {
    it('gives 0.9 * (1 - 0.5 * ln(rank) / ln(500)): 9000 at the top, 4500 at the last place', () => {
      expect(
        computePopularityScores([
          signals({ twitchRank: 1 }),
          signals({ twitchRank: 2 }),
          signals({ twitchRank: 500 }),
        ])
      ).toEqual([9000, Math.round(0.9 * (1 - (0.5 * Math.log(2)) / Math.log(500)) * 10_000), 4500])
    })
  })

  it('takes the best of the three signals', () => {
    const [playingWins, steamWins, twitchWins] = computePopularityScores([
      signals({ playing: 100, steamRank: 100, twitchRank: 500 }),
      signals({ playing: 0.5, steamRank: 1, twitchRank: 500 }),
      signals({ playing: 0.5, steamRank: 100, twitchRank: 1 }),
    ])

    expect(playingWins).toBe(10_000)
    expect(steamWins).toBe(10_000)
    expect(twitchWins).toBe(9000)
  })

  it('counts a missing signal as 0', () => {
    expect(
      computePopularityScores([signals(), signals({ steamRank: 100 }), signals({ playing: 3 })])
    ).toEqual([0, 5000, 10_000])
  })

  it('gives tied games one score', () => {
    const playing = computePopularityScores([
      signals({ playing: 5 }),
      signals({ playing: 5 }),
      signals({ playing: 9 }),
    ])
    expect(playing[0]).toBe(playing[1])
    expect(computePopularityScores([signals({ playing: 7 }), signals({ playing: 7 })])).toEqual([
      10_000, 10_000,
    ])
    expect(computePopularityScores([signals({ steamRank: 1 }), signals({ playing: 4 })])).toEqual([
      10_000, 10_000,
    ])
  })

  it('returns an integer between 0 and 10000 for every game', () => {
    const scores = computePopularityScores(
      Array.from({ length: 97 }, (_, index) =>
        signals({
          playing: index % 3 === 0 ? null : (index * 7.31) % 53,
          steamRank: index % 5 === 0 ? index + 1 : null,
          twitchRank: index % 7 === 0 ? index * 5 + 1 : null,
        })
      )
    )

    for (const score of scores) {
      expect(Number.isInteger(score)).toBe(true)
      expect(score).toBeGreaterThanOrEqual(0)
      expect(score).toBeLessThanOrEqual(10_000)
    }
  })

  it('handles a candidate list the size of the full catalog', () => {
    const many = Array.from({ length: 200_000 }, (_, index) => signals({ playing: index + 1 }))

    expect(computePopularityScores(many).at(-1)).toBe(10_000)
  })

  it('handles an empty candidate list', () => {
    expect(computePopularityScores([])).toEqual([])
  })
})
