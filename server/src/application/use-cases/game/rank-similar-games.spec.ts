import { describe, expect, it, vi } from 'vitest'
import type { GameFacet, RankingGame } from '@domain/entities/game.entity'
import { createMockRankingGame } from '@test/mocks'
import { byPopularityThenId } from './popularity-order'
import { rankSimilarGames } from './rank-similar-games'
import { createSimilarityScorer, createValueTally } from './similarity-score'

const SHOOTER: GameFacet = { slug: 'shooter', name: 'Shooter' }
const SPORT: GameFacet = { slug: 'sport', name: 'Sport' }

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`

/** A detailed shooter named after its number, unranked. */
function game(n: number, overrides: Partial<RankingGame> = {}): RankingGame {
  return createMockRankingGame({
    id: id(n),
    igdbId: n,
    slug: `game-${n}`,
    genres: [SHOOTER],
    ...overrides,
  })
}

const CURRENT = game(1, { slug: 'current' })
/** Keeps `shooter` rare enough to weigh something. */
const UNRELATED = game(999, { genres: [SPORT] })

/** The numbers of the games stored as similar to game 1, best first. */
async function rankedFor(
  listed: readonly RankingGame[],
  similarIgdbIds: readonly number[] = []
): Promise<number[]> {
  const rankings = await rankSimilarGames([{ ...CURRENT, similarIgdbIds }, UNRELATED, ...listed])
  const own = rankings.find(({ gameId }) => gameId === CURRENT.id)

  return own!.similarGameIds.map((similarId) => Number(similarId.slice(-12)))
}

/** Games 2 to `last`, each less popular than the one before. */
function byRank(last: number, overrides: (n: number) => Partial<RankingGame> = () => ({})) {
  return Array.from({ length: last - 1 }, (_, index) => {
    const n = index + 2
    return game(n, { popularity: 9_000 - n * 100, ...overrides(n) })
  })
}

/** The same numbers in [0, 1) on every run. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48_271) % 2_147_483_647
    return state / 2_147_483_647
  }
}

/**
 * Games with a few values of each signal, repeated popularities and lists of
 * similar games, so most candidates tie and many groups can be skipped.
 */
function randomCatalog(size: number): RankingGame[] {
  const random = seeded(236)
  const facets = (names: string[], chance: number) =>
    names.filter(() => random() < chance).map((slug) => ({ slug, name: slug }))

  return Array.from({ length: size }, (_, index) =>
    game(index + 1, {
      genres: facets(['shooter', 'sport', 'moba', 'indie', 'racing', 'puzzle'], 0.3),
      gameModes: facets(['multiplayer', 'co-op', 'battle-royale'], 0.4),
      perspectives: facets(['first-person', 'third-person'], 0.5),
      popularity: Math.floor(random() * 5) * 2_500,
      similarIgdbIds: Array.from({ length: 4 }, () => 1 + Math.floor(random() * size)),
    })
  )
}

/** The ranking without any shortcut: every candidate scored and all of them sorted. */
function rankByScoringEverything(listed: readonly RankingGame[]) {
  const tally = createValueTally()
  listed.forEach((one) => tally.add(one))
  const scorer = createSimilarityScorer(tally)

  return listed.map((reference) => {
    const score = scorer.scoreAgainst({ ...reference, similarIgdbIds: reference.similarIgdbIds! })
    const genres = new Set(reference.genres.map(({ slug }) => slug))
    const similarGameIds = listed
      .filter((other) => other.id !== reference.id)
      .filter((other) => other.genres.some(({ slug }) => genres.has(slug)))
      .map((other) => ({ other, score: score.of(scorer.prepare(other)) }))
      .sort((a, b) => b.score - a.score || byPopularityThenId(a.other, b.other))
      .slice(0, 10)
      .map(({ other }) => other.id)

    return { gameId: reference.id, similarGameIds }
  })
}

describe('rankSimilarGames', () => {
  it('stores the 10 best by score, best first, whatever order the games come in', async () => {
    const listed = byRank(14).reverse()

    expect(await rankedFor(listed)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  })

  it('lets the IGDB list lift a game above a more popular one', async () => {
    const listed = [game(2, { popularity: 3_000 }), game(3)]

    expect(await rankedFor(listed, [3])).toEqual([3, 2])
  })

  it('breaks an equal score by the higher popularity', async () => {
    // The IGDB list, a shared game mode and a shared perspective are 1 point
    // each, together as much as 10000 popularity.
    const shared = {
      gameModes: [{ slug: 'co-op', name: 'Co-op' }],
      perspectives: [{ slug: 'first-person', name: 'First person' }],
    }
    const reference = { ...CURRENT, ...shared, similarIgdbIds: [2] }

    const rankings = await rankSimilarGames([
      reference,
      UNRELATED,
      game(2, shared),
      game(3, { popularity: 10_000 }),
    ])

    expect(rankings[0]).toEqual({ gameId: CURRENT.id, similarGameIds: [id(3), id(2)] })
  })

  it('breaks an equal score and popularity by the lowest id', async () => {
    expect(await rankedFor([game(3), game(2)])).toEqual([2, 3])
  })

  it('keeps the lowest ids when a tie crosses the 10th place', async () => {
    const listed = Array.from({ length: 12 }, (_, index) => game(13 - index))

    expect(await rankedFor(listed)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  })

  it('leaves out a game that shares no genre, however popular or listed by IGDB', async () => {
    const listed = [game(2, { genres: [SPORT], popularity: 10_000 }), game(3)]

    expect(await rankedFor(listed, [2])).toEqual([3])
  })

  it('finds a game that shares only one of several genres', async () => {
    const listed = [game(2, { genres: [SPORT, SHOOTER] })]

    expect(await rankedFor(listed)).toEqual([2])
  })

  it('keeps apart genre sets that only read alike joined by commas', async () => {
    const listed = [
      game(2, { genres: [{ slug: 'shooter,sport', name: 'One genre' }], popularity: 900 }),
      game(3, { genres: [SHOOTER, SPORT], popularity: 100 }),
    ]

    expect(await rankedFor(listed)).toEqual([3])
  })

  it('leaves out the game itself', async () => {
    expect(await rankedFor([game(2)], [1])).toEqual([2])
  })

  it('leaves out a game that does not own its slug', async () => {
    const listed = [
      game(2, { slug: 'shared', popularity: 100 }),
      game(3, { slug: 'shared', popularity: 900 }),
      game(4, { slug: 'current', popularity: 0 }),
    ]

    expect(await rankedFor(listed)).toEqual([3])
  })

  it('gives an equally popular slug to the lowest id', async () => {
    const listed = [game(3, { slug: 'shared' }), game(2, { slug: 'shared' })]

    expect(await rankedFor(listed)).toEqual([2])
  })

  it('leaves out a game whose slug cannot name a Game Page', async () => {
    const listed = [
      game(2, { slug: 'warioware-inc-dot-mega-microgame$' }),
      game(3, { slug: ' padded ' }),
      game(4, { slug: 'a'.repeat(101) }),
      game(5),
    ]

    expect(await rankedFor(listed)).toEqual([5])
  })

  it('takes the 10 best among the games the page can link to', async () => {
    const listed = byRank(14, (n) => (n <= 3 ? { slug: `unlinkable-${n}$` } : {}))

    expect(await rankedFor(listed)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
  })

  it('stores an empty list for a detailed game nothing is similar to', async () => {
    expect(await rankedFor([])).toEqual([])
  })

  it('ranks every detailed game, and counts one without details as a candidate only', async () => {
    const bare = game(2, { similarIgdbIds: null })

    const rankings = await rankSimilarGames([CURRENT, bare, game(3), UNRELATED])

    expect(rankings).toHaveLength(3)
    expect(rankings).toEqual(
      expect.arrayContaining([
        { gameId: CURRENT.id, similarGameIds: [id(2), id(3)] },
        { gameId: game(3).id, similarGameIds: [CURRENT.id, id(2)] },
        { gameId: UNRELATED.id, similarGameIds: [] },
      ])
    )
  })

  it('ranks a game that shares its slug with a more popular one', async () => {
    const shadowed = game(2, { slug: 'shared', popularity: 100 })
    const owner = game(3, { slug: 'shared', popularity: 900 })

    const rankings = await rankSimilarGames([shadowed, owner, UNRELATED])

    expect(rankings).toEqual(
      expect.arrayContaining([{ gameId: shadowed.id, similarGameIds: [owner.id] }])
    )
  })

  it('stores what scoring every candidate would, over a catalog full of ties', async () => {
    const listed = randomCatalog(400)

    const rankings = await rankSimilarGames(listed)

    expect(rankings).toEqual(rankByScoringEverything(listed))
  })

  it('gives the event loop a turn between games', async () => {
    const pause = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)

    await rankSimilarGames([CURRENT, UNRELATED, game(2)], pause)

    // Once per game counted, once per game prepared and once per game ranked.
    expect(pause).toHaveBeenCalledTimes(9)
  })
})
