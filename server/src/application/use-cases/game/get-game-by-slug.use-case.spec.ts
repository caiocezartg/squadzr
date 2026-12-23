import { beforeEach, describe, expect, it } from 'vitest'
import type { PopularGame } from '@domain/entities/game.entity'
import { GameNotFoundError } from '@application/errors'
import { FakeClock } from '@test/harness/clock'
import {
  createMockGame,
  createMockGameDetails,
  createMockGameRepository,
  createMockSimilarCandidate,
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
      genres: [{ slug: 'shooter', name: 'Shooter' }],
    })

    const similar = (igdbId: number) =>
      createMockSimilarCandidate({
        id: `00000000-0000-0000-0000-0000000001${String(igdbId).padStart(2, '0')}`,
        igdbId,
        name: `Game ${igdbId}`,
        slug: `game-${igdbId}`,
        coverUrl: `https://cdn.squadzr.test/${igdbId}.jpg`,
        genres: current.game.genres,
      })

    const listedAs = (igdbId: number) => ({
      name: `Game ${igdbId}`,
      slug: `game-${igdbId}`,
      coverUrl: `https://cdn.squadzr.test/${igdbId}.jpg`,
    })

    beforeEach(() => {
      mockGameRepository.findBySlug.mockResolvedValue([current])
    })

    it('returns no details for a Game no import has detailed yet', async () => {
      const result = await useCase.execute({ slug: 'counter-strike-2' })

      expect(result).toEqual({ game: current })
      expect(mockGameRepository.findDetails).toHaveBeenCalledWith(current.game.id)
      expect(mockGameRepository.findSimilarCandidates).not.toHaveBeenCalled()
    })

    it('returns the stored details with the games ranked against this one', async () => {
      const stored = {
        summary: 'A tactical shooter.',
        releaseDate: '2023-09-27',
        developers: ['Valve'],
        trailerVideoId: 's6BNHro0vSg',
      }
      mockGameRepository.findDetails.mockResolvedValue(
        createMockGameDetails({ ...stored, similarIgdbIds: [3] })
      )
      mockGameRepository.findSimilarCandidates.mockResolvedValue([similar(2), similar(3)])

      const result = await useCase.execute({ slug: 'counter-strike-2' })

      const { similarIgdbIds: _ids, ...empty } = createMockGameDetails()
      expect(result.details).toEqual({
        ...empty,
        ...stored,
        similarGames: [listedAs(3), listedAs(2)],
      })
      expect(mockGameRepository.findSimilarCandidates).toHaveBeenCalledWith({ now: NOW })
    })

    it('ranks games for a Game the source lists nothing for', async () => {
      mockGameRepository.findDetails.mockResolvedValue(createMockGameDetails())
      mockGameRepository.findSimilarCandidates.mockResolvedValue([similar(2)])

      const result = await useCase.execute({ slug: 'counter-strike-2' })

      expect(result.details?.similarGames).toEqual([listedAs(2)])
    })

    it('reads the candidates once, however many there are', async () => {
      mockGameRepository.findDetails.mockResolvedValue(createMockGameDetails())
      mockGameRepository.findSimilarCandidates.mockResolvedValue(
        Array.from({ length: 40 }, (_, index) => similar(index + 2))
      )

      await useCase.execute({ slug: 'counter-strike-2' })

      expect(mockGameRepository.findSimilarCandidates).toHaveBeenCalledOnce()
    })
  })
})
