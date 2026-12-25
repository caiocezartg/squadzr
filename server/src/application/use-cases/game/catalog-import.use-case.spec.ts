import { describe, expect, it } from 'vitest'
import { createCandidate, FakeGameCatalogSource } from '@test/harness/game-catalog-source'
import { createMockGameRepository } from '@test/mocks'
import { CatalogImportSafetyError, CatalogImportUseCase } from './catalog-import.use-case'

function setup(minimumCandidates = 1) {
  const source = new FakeGameCatalogSource()
  const repository = createMockGameRepository()
  repository.runInTransaction.mockImplementation((work) => work(repository))
  const useCase = new CatalogImportUseCase(
    source,
    repository,
    [],
    { minimumRetainedFraction: 0.5, minimumCandidates },
    new Map()
  )
  const upserted = () => repository.upsertByIgdbId.mock.calls.map(([input]) => input)

  return { source, repository, useCase, upserted }
}

const candidate = (igdbId: number, overrides: Parameters<typeof createCandidate>[0] = {}) =>
  createCandidate({ igdbId, name: `Game ${igdbId}`, slug: `game-${igdbId}`, ...overrides })

describe('CatalogImportUseCase', () => {
  it.each([
    ['a slug longer than 100 characters', { slug: 'a'.repeat(101) }],
    ['a slug no Game Page can have', { slug: 'mega-microgame$' }],
    ['a name longer than 255 characters', { name: 'a'.repeat(256) }],
  ])('skips a candidate with %s, counts it as invalid and goes on', async (_case, overrides) => {
    const { source, useCase, upserted } = setup()
    source.withCandidates([candidate(1), candidate(2, overrides), candidate(3)]).withInvalid(2)

    const summary = await useCase.execute()

    expect(upserted().map((input) => input.igdbId)).toEqual([1, 3])
    expect(summary).toMatchObject({ created: 2, received: 2, dropped: 0, invalid: 3 })
  })

  it('keeps a candidate with the longest slug and name the database holds', async () => {
    const { source, useCase, upserted } = setup()
    // 255 characters the database counts as one each, 510 UTF-16 units.
    source.withCandidates([candidate(1, { slug: 'a'.repeat(100), name: '𠀀'.repeat(255) })])

    const summary = await useCase.execute()

    expect(upserted()).toHaveLength(1)
    expect(summary.invalid).toBe(0)
  })

  it('counts only the candidates it can hold against the safety floor', async () => {
    const { source, useCase, upserted } = setup(2)
    source.withCandidates([candidate(1), candidate(2, { slug: 'a'.repeat(101) })])

    await expect(useCase.execute()).rejects.toThrow(CatalogImportSafetyError)
    expect(upserted()).toEqual([])
  })

  it('scores the candidates of every batch together and writes each one once, in order', async () => {
    const { source, useCase, upserted } = setup()
    source
      .withCandidates([
        candidate(1, { popularitySignals: { playing: 1, steamRank: null, twitchRank: null } }),
        candidate(2, { popularitySignals: { playing: null, steamRank: 100, twitchRank: null } }),
        candidate(1, { name: 'Duplicate' }),
        candidate(3, { popularitySignals: { playing: 3, steamRank: null, twitchRank: null } }),
        candidate(4, { popularitySignals: { playing: null, steamRank: null, twitchRank: 1 } }),
      ])
      .inBatchesOf(2)

    const summary = await useCase.execute()

    expect(upserted().map(({ igdbId, name, popularity }) => [igdbId, name, popularity])).toEqual([
      [1, 'Game 1', 5000],
      [2, 'Game 2', 5000],
      [3, 'Game 3', 10_000],
      [4, 'Game 4', 9000],
    ])
    expect(summary).toMatchObject({ created: 4, received: 5, dropped: 1, invalid: 0 })
  })

  it('hands the repository the candidate exactly as the source sent it', async () => {
    const { source, useCase, upserted } = setup()
    const sent = candidate(7, {
      aliases: ['g7'],
      details: {
        ...createCandidate().details,
        summary: 'Um jogo, “com” acentuação.\n第二行',
        developers: ['Studio'],
        similarIgdbIds: [1, 2],
      },
    })
    source.withCandidates([sent])

    await useCase.execute()

    expect(upserted()[0]).toMatchObject({
      name: sent.name,
      genres: sent.genres,
      platforms: sent.platforms,
      aliases: ['g7'],
      coverUrl: sent.coverUrl,
      thumbnailUrl: sent.thumbnailUrl,
      details: sent.details,
    })
  })

  it('writes nothing when the source fails after its first batch', async () => {
    const { source, repository, useCase } = setup()
    source.fetchCandidates = async function* () {
      yield { candidates: [candidate(1)], invalid: 0 }
      throw new Error('page 2 failed')
    }

    await expect(useCase.execute()).rejects.toThrow('page 2 failed')
    expect(repository.runInTransaction).not.toHaveBeenCalled()
  })
})
