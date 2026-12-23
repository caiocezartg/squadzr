import { describe, expect, it } from 'vitest'
import type { GameFacet, SimilarGameCandidate } from '@domain/entities/game.entity'
import { createMockSimilarCandidate } from '@test/mocks'
import { pickSimilarGames } from './similar-games'

const SHOOTER: GameFacet = { slug: 'shooter', name: 'Shooter' }
const SPORT: GameFacet = { slug: 'sport', name: 'Sport' }

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`

/** A shooter named after its number, unranked and with no Open Squad. */
function game(n: number, overrides: Partial<SimilarGameCandidate> = {}): SimilarGameCandidate {
  return createMockSimilarCandidate({
    id: id(n),
    igdbId: n,
    name: `Game ${n}`,
    slug: `game-${n}`,
    coverUrl: `https://cdn.squadzr.test/${n}.jpg`,
    genres: [SHOOTER],
    ...overrides,
  })
}

const CURRENT = game(1, { slug: 'current' })
/** Keeps `shooter` rare enough to weigh something. */
const UNRELATED = game(999, { genres: [SPORT] })

function pickSlugs(
  listed: readonly SimilarGameCandidate[],
  similarIgdbIds: readonly number[] = []
): string[] {
  const reference = { ...CURRENT, similarIgdbIds }
  return pickSimilarGames(reference, [CURRENT, UNRELATED, ...listed]).map(({ slug }) => slug)
}

/** Games 2 to `last`, each less popular than the one before. */
function byRank(
  last: number,
  overrides: (n: number) => Partial<SimilarGameCandidate> = () => ({})
) {
  return Array.from({ length: last - 1 }, (_, index) => {
    const n = index + 2
    return game(n, { popularity: 9_000 - n * 100, ...overrides(n) })
  })
}

describe('pickSimilarGames', () => {
  it('returns the name, slug and cover of each game', () => {
    const reference = { ...CURRENT, similarIgdbIds: [] }

    expect(pickSimilarGames(reference, [CURRENT, UNRELATED, game(2)])).toEqual([
      { name: 'Game 2', slug: 'game-2', coverUrl: 'https://cdn.squadzr.test/2.jpg' },
    ])
  })

  it('lists the 5 best scores, best first, whatever order the games come in', () => {
    const listed = byRank(8).reverse()

    expect(pickSlugs(listed)).toEqual(['game-2', 'game-3', 'game-4', 'game-5', 'game-6'])
  })

  it('lets the IGDB list lift a game above a more popular one', () => {
    const listed = [game(2, { popularity: 4_000 }), game(3)]

    expect(pickSlugs(listed, [3])).toEqual(['game-3', 'game-2'])
  })

  it('breaks an equal score by the higher popularity', () => {
    // The IGDB list is worth 1 point, as much as 5000 popularity.
    const listed = [game(2), game(3, { popularity: 5_000 })]

    expect(pickSlugs(listed, [2])).toEqual(['game-3', 'game-2'])
  })

  it('breaks an equal score and popularity by the lowest id', () => {
    expect(pickSlugs([game(3), game(2)])).toEqual(['game-2', 'game-3'])
  })

  it('leaves out a game that shares no genre, however popular or listed by IGDB', () => {
    const listed = [game(2, { genres: [SPORT], popularity: 10_000 }), game(3)]

    expect(pickSlugs(listed, [2])).toEqual(['game-3'])
  })

  it('leaves out the game itself', () => {
    expect(pickSlugs([game(2)], [1])).toEqual(['game-2'])
  })

  it('leaves out a game that does not own its slug', () => {
    const listed = [
      game(2, { slug: 'shared', name: 'Shadowed', popularity: 100 }),
      game(3, { slug: 'shared', name: 'Owner', popularity: 900 }),
      game(4, { slug: 'current', popularity: 0 }),
    ]

    const reference = { ...CURRENT, similarIgdbIds: [] }
    expect(pickSimilarGames(reference, [CURRENT, UNRELATED, ...listed])).toEqual([
      expect.objectContaining({ name: 'Owner' }),
    ])
  })

  it('gives an equally popular slug to the lowest id', () => {
    const listed = [
      game(3, { slug: 'shared', name: 'Shadowed' }),
      game(2, { slug: 'shared', name: 'Owner' }),
    ]

    const reference = { ...CURRENT, similarIgdbIds: [] }
    expect(pickSimilarGames(reference, [CURRENT, UNRELATED, ...listed])).toEqual([
      expect.objectContaining({ name: 'Owner' }),
    ])
  })

  it('leaves out a game whose slug cannot name a Game Page', () => {
    const listed = [
      game(2, { slug: 'warioware-inc-dot-mega-microgame$' }),
      game(3, { slug: ' padded ' }),
      game(4, { slug: 'a'.repeat(101) }),
      game(5),
    ]

    expect(pickSlugs(listed)).toEqual(['game-5'])
  })

  it('lists none when no game shares a genre', () => {
    expect(pickSlugs([])).toEqual([])
  })

  describe('Open Squads', () => {
    it('puts them first among the 10 best, each group by score', () => {
      const listed = byRank(12, (n) => ({ openSquadCount: n === 11 || n === 7 ? 1 : 0 }))

      expect(pickSlugs(listed)).toEqual(['game-7', 'game-11', 'game-2', 'game-3', 'game-4'])
    })

    it('never lets a game outside the 10 best in for having a Squad', () => {
      const listed = byRank(12, (n) => ({ openSquadCount: n === 12 ? 9 : 0 }))

      expect(pickSlugs(listed)).toEqual(['game-2', 'game-3', 'game-4', 'game-5', 'game-6'])
    })

    it('takes the 10 best among the games the page can link to', () => {
      // Games 2 and 3 cannot be linked, so of those that can game 13 is the 10th and 14 the 11th.
      const listed = byRank(14, (n) => ({
        ...(n <= 3 && { slug: `unlinkable-${n}$` }),
        openSquadCount: n >= 13 ? 1 : 0,
      }))

      expect(pickSlugs(listed)).toEqual(['game-13', 'game-4', 'game-5', 'game-6', 'game-7'])
    })
  })
})
