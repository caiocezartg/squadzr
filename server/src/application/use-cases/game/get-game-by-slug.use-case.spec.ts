import { beforeEach, describe, expect, it } from 'vitest'
import type { PopularGame } from '@domain/entities/game.entity'
import { GameNotFoundError } from '@application/errors'
import { FakeClock } from '@test/harness/clock'
import { createMockGame, createMockGameDetails, createMockGameRepository } from '@test/mocks'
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

    function similar(
      igdbId: number,
      overrides: Parameters<typeof createMockGame>[0] = {},
      openSquadCount = 0
    ): PopularGame {
      return {
        ...popularEntry(
          {
            id: `00000000-0000-0000-0000-0000000001${String(igdbId).padStart(2, '0')}`,
            igdbId,
            name: `Game ${igdbId}`,
            slug: `game-${igdbId}`,
            coverUrl: `https://cdn.squadzr.test/${igdbId}.jpg`,
            ...overrides,
          },
          { openSquadCount }
        ),
        isCanonicalForSlug: true,
      }
    }

    async function similarSlugs(
      similarIgdbIds: readonly number[],
      found: readonly PopularGame[]
    ): Promise<string[] | undefined> {
      mockGameRepository.findDetails.mockResolvedValue(createMockGameDetails({ similarIgdbIds }))
      mockGameRepository.findListedByIgdbIds.mockResolvedValue([...found])

      const result = await useCase.execute({ slug: 'counter-strike-2' })

      return result.details?.similarGames.map((game) => game.slug)
    }

    beforeEach(() => {
      mockGameRepository.findBySlug.mockResolvedValue([current])
    })

    it('returns no details for a Game no import has detailed yet', async () => {
      const result = await useCase.execute({ slug: 'counter-strike-2' })

      expect(result).toEqual({ game: current })
      expect(mockGameRepository.findDetails).toHaveBeenCalledWith(current.game.id)
      expect(mockGameRepository.findListedByIgdbIds).not.toHaveBeenCalled()
    })

    it('returns the stored details with the similar ids resolved into games', async () => {
      const stored = {
        summary: 'A tactical shooter.',
        releaseDate: '2023-09-27',
        developers: ['Valve'],
        trailerVideoId: 's6BNHro0vSg',
      }
      mockGameRepository.findDetails.mockResolvedValue(
        createMockGameDetails({ ...stored, similarIgdbIds: [2] })
      )
      mockGameRepository.findListedByIgdbIds.mockResolvedValue([similar(2)])

      const result = await useCase.execute({ slug: 'counter-strike-2' })

      const { similarIgdbIds: _ids, ...empty } = createMockGameDetails()
      expect(result.details).toEqual({
        ...empty,
        ...stored,
        similarGames: [
          { name: 'Game 2', slug: 'game-2', coverUrl: 'https://cdn.squadzr.test/2.jpg' },
        ],
      })
      expect(mockGameRepository.findListedByIgdbIds).toHaveBeenCalledWith({
        igdbIds: [2],
        now: NOW,
      })
    })

    it('lists games with an Open Squad first, then keeps the source order', async () => {
      const found = [similar(5, {}, 1), similar(2), similar(4, {}, 7), similar(3)]

      expect(await similarSlugs([2, 3, 4, 5], found)).toEqual([
        'game-4',
        'game-5',
        'game-2',
        'game-3',
      ])
    })

    it('lists at most 5 games, taken after the Open Squads move up', async () => {
      const ids = [2, 3, 4, 5, 6, 7, 8]
      const found = ids.map((id) => similar(id, {}, id === 8 ? 1 : 0))

      expect(await similarSlugs(ids, found)).toEqual([
        'game-8',
        'game-2',
        'game-3',
        'game-4',
        'game-5',
      ])
    })

    it('leaves out the game itself, unlisted and unimported ones', async () => {
      // IGDB id 1 is the Game being looked up; 99 is not in the catalog.
      const itself = similar(1, { id: current.game.id, slug: 'counter-strike-2' })
      const found = [itself, similar(2, { listed: false }), similar(3)]

      expect(await similarSlugs([1, 2, 3, 99], found)).toEqual(['game-3'])
    })

    it('leaves out a game that does not own its slug', async () => {
      const shadowed = { ...similar(2), isCanonicalForSlug: false }

      expect(await similarSlugs([2, 3], [shadowed, similar(3)])).toEqual(['game-3'])
    })

    it('leaves out a game whose slug cannot name a Game Page', async () => {
      const found = [
        similar(2, { slug: 'warioware-inc-dot-mega-microgame$' }),
        similar(3, { slug: ' padded ' }),
        similar(4, { slug: 'a'.repeat(101) }),
        similar(5),
      ]

      expect(await similarSlugs([2, 3, 4, 5], found)).toEqual(['game-5'])
    })

    it('lists none when the details name none', async () => {
      expect(await similarSlugs([], [])).toEqual([])
    })
  })
})
