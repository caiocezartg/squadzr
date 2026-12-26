import type { IGameRepository } from '@domain/repositories/game.repository'

type Overrides = (inner: IGameRepository) => Partial<IGameRepository>

/** Delegates every call to `inner`, transactions included, but the ones overridden. */
function overriding(inner: IGameRepository, overrides: Overrides): IGameRepository {
  return {
    findById: (id) => inner.findById(id),
    findCatalogEntries: () => inner.findCatalogEntries(),
    search: (input) => inner.search(input),
    findPopular: (input) => inner.findPopular(input),
    findCatalogPage: (input) => inner.findCatalogPage(input),
    findBySlug: (input) => inner.findBySlug(input),
    findDetails: (gameId) => inner.findDetails(gameId),
    findListedSimilarGames: (input) => inner.findListedSimilarGames(input),
    findRankingGames: () => inner.findRankingGames(),
    replaceSimilarGames: (rankings) => inner.replaceSimilarGames(rankings),
    countListed: () => inner.countListed(),
    upsertByIgdbId: (input) => inner.upsertByIgdbId(input),
    delistByIgdbIds: (igdbIds) => inner.delistByIgdbIds(igdbIds),
    relistByIgdbIds: (igdbIds) => inner.relistByIgdbIds(igdbIds),
    acquireCatalogImportLock: () => inner.acquireCatalogImportLock(),
    runInTransaction: (work) => inner.runInTransaction((tx) => work(overriding(tx, overrides))),
    ...overrides(inner),
  }
}

/** Fails at the relist, after the delist. */
export function failAtRelist(inner: IGameRepository): IGameRepository {
  return overriding(inner, () => ({
    relistByIgdbIds: () => Promise.reject(new Error('relist failed after delist')),
  }))
}

/** Fails once every write of the run is done, the ranked similar games included. */
export function failAfterStoringSimilarGames(inner: IGameRepository): IGameRepository {
  return overriding(inner, (repository) => ({
    replaceSimilarGames: async (rankings) => {
      await repository.replaceSimilarGames(rankings)
      throw new Error('run failed after storing the similar games')
    },
  }))
}
