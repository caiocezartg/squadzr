import { beforeEach, describe, expect, it } from 'vitest'
import type { PopularGame } from '@domain/entities/game.entity'
import { GameNotFoundError } from '@application/errors'
import { FakeClock } from '@test/harness/clock'
import {
  createMockGame,
  createMockGameDetails,
  createMockGameRepository,
  createMockStoredGameDetails,
  createMockStoredSimilarGame,
} from '@test/mocks'
import { GetGameBySlugUseCase } from './get-game-by-slug.use-case'

const NOW = new Date('2031-06-01T12:00:00.000Z')

function popularEntry(
  overrides: Parameters<typeof createMockGame>[0] = {},
  extras: Partial<Pick<PopularGame, 'openSquadCount' | 'topTags'>> = {}
): PopularGame {
  return {
    game: createMockGame(overrides),
    openSquadCount: extras.openSquadCount ?? 0,
    topTags: extras.topTags ?? [],
  }
}

describe('GetGameBySlugUseCase', () => {
  let useCase: GetGameBySlugUseCase
  let mockGameRepository: ReturnType<typeof createMockGameRepository>
  let clock: FakeClock

  beforeEach(() => {
    mockGameRepository = createMockGameRepository()
    clock = new FakeClock(NOW)
    useCase = new GetGameBySlugUseCase(mockGameRepository, clock)
  })

  it('returns the Listed Game with its open squad count and top tags', async () => {
    const entry = popularEntry(
      { id: '00000000-0000-0000-0000-000000000001', slug: 'league-of-legends' },
      { openSquadCount: 4, topTags: ['ranked', 'duo'] }
    )
    mockGameRepository.findBySlug.mockResolvedValue([entry])

    const result = await useCase.execute({ slug: 'league-of-legends' })

    expect(result).toEqual({ game: entry })
    expect(mockGameRepository.findBySlug).toHaveBeenCalledWith({
      slug: 'league-of-legends',
      now: NOW,
    })
    expect(mockGameRepository.findBySlug).toHaveBeenCalledOnce()
  })

  it('picks the Listed Game with the highest popularity when several share a slug', async () => {
    const lower = popularEntry(
      { id: '00000000-0000-0000-0000-000000000001', slug: 'doom', popularity: 100 },
      { openSquadCount: 1 }
    )
    const higher = popularEntry(
      { id: '00000000-0000-0000-0000-000000000002', slug: 'doom', popularity: 900 },
      { openSquadCount: 5, topTags: ['coop'] }
    )
    mockGameRepository.findBySlug.mockResolvedValue([lower, higher])

    const result = await useCase.execute({ slug: 'doom' })

    expect(result.game).toEqual(higher)
  })

  it('breaks an equal-popularity tie between Listed Games by the lowest id', async () => {
    const higherId = popularEntry({
      id: '00000000-0000-0000-0000-00000000000b',
      slug: 'doom',
      popularity: 500,
    })
    const lowerId = popularEntry({
      id: '00000000-0000-0000-0000-00000000000a',
      slug: 'doom',
      popularity: 500,
    })
    mockGameRepository.findBySlug.mockResolvedValue([higherId, lowerId])

    const result = await useCase.execute({ slug: 'doom' })

    expect(result.game).toEqual(lowerId)
  })

  it('ignores delisted games sharing the slug even when their popularity is higher', async () => {
    const delisted = popularEntry({
      id: '00000000-0000-0000-0000-000000000001',
      slug: 'doom',
      popularity: 9_000,
      listed: false,
    })
    const listed = popularEntry({
      id: '00000000-0000-0000-0000-000000000002',
      slug: 'doom',
      popularity: 50,
      listed: true,
    })
    mockGameRepository.findBySlug.mockResolvedValue([delisted, listed])

    const result = await useCase.execute({ slug: 'doom' })

    expect(result.game).toEqual(listed)
  })

  it('throws GameNotFoundError for a delisted-only slug', async () => {
    const delisted = popularEntry({ slug: 'legacy-only', listed: false })
    mockGameRepository.findBySlug.mockResolvedValue([delisted])

    const error = await useCase.execute({ slug: 'legacy-only' }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(GameNotFoundError)
    expect(error).toMatchObject({ code: 'GAME_NOT_FOUND', statusCode: 404 })
  })

  it('throws GameNotFoundError for an unknown slug', async () => {
    mockGameRepository.findBySlug.mockResolvedValue([])

    const error = await useCase.execute({ slug: 'no-such-game' }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(GameNotFoundError)
    expect(error).toMatchObject({ code: 'GAME_NOT_FOUND', statusCode: 404 })
  })

  describe('details (#230)', () => {
    const current = popularEntry({
      id: '00000000-0000-0000-0000-000000000001',
      slug: 'counter-strike-2',
      igdbId: 1,
    })

    const similarId = (n: number) =>
      `00000000-0000-0000-0000-0000000001${String(n).padStart(2, '0')}`

    const similar = (n: number) =>
      createMockStoredSimilarGame({
        id: similarId(n),
        name: `Game ${n}`,
        slug: `game-${n}`,
        coverUrl: `https://cdn.squadzr.test/${n}.jpg`,
      })

    const listedAs = (n: number) => ({
      name: `Game ${n}`,
      slug: `game-${n}`,
      coverUrl: `https://cdn.squadzr.test/${n}.jpg`,
    })

    beforeEach(() => {
      mockGameRepository.findBySlug.mockResolvedValue([current])
    })

    it('returns no details for a Game no import has detailed yet', async () => {
      const result = await useCase.execute({ slug: 'counter-strike-2' })

      expect(result).toEqual({ game: current })
      expect(mockGameRepository.findDetails).toHaveBeenCalledWith(current.game.id)
      expect(mockGameRepository.findListedSimilarGames).not.toHaveBeenCalled()
    })

    it('returns the stored details with the stored similar games in their order', async () => {
      const stored = {
        summary: 'A tactical shooter.',
        releaseDate: '2023-09-27',
        developers: ['Valve'],
        trailerVideoId: 's6BNHro0vSg',
      }
      const similarGameIds = [similarId(3), similarId(2)]
      mockGameRepository.findDetails.mockResolvedValue(
        createMockStoredGameDetails({ ...stored, similarIgdbIds: [2], similarGameIds })
      )
      mockGameRepository.findListedSimilarGames.mockResolvedValue([similar(2), similar(3)])

      const result = await useCase.execute({ slug: 'counter-strike-2' })

      const { similarIgdbIds: _ids, ...empty } = createMockGameDetails()
      expect(result.details).toEqual({
        ...empty,
        ...stored,
        similarGames: [listedAs(3), listedAs(2)],
      })
      expect(mockGameRepository.findListedSimilarGames).toHaveBeenCalledWith({
        ids: similarGameIds,
        now: NOW,
      })
    })

    it('answers with no similar games while the stored list is empty', async () => {
      mockGameRepository.findDetails.mockResolvedValue(createMockStoredGameDetails())

      const result = await useCase.execute({ slug: 'counter-strike-2' })

      expect(result.details?.similarGames).toEqual([])
    })

    it('reads the game, its details and its similar games once, never the catalog', async () => {
      const similarGameIds = Array.from({ length: 10 }, (_, index) => similarId(index + 2))
      mockGameRepository.findDetails.mockResolvedValue(
        createMockStoredGameDetails({ similarGameIds })
      )

      await useCase.execute({ slug: 'counter-strike-2' })

      expect(mockGameRepository.findBySlug).toHaveBeenCalledOnce()
      expect(mockGameRepository.findDetails).toHaveBeenCalledOnce()
      expect(mockGameRepository.findListedSimilarGames).toHaveBeenCalledOnce()
      expect(mockGameRepository.findCatalogEntries).not.toHaveBeenCalled()
      expect(mockGameRepository.findRankingGames).not.toHaveBeenCalled()
    })
  })
})
