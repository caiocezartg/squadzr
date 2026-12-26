import { vi, type Mock } from 'vitest'
import type {
  CatalogEntry,
  CatalogPage,
  Game,
  GameDetails,
  PopularGame,
  SearchedGame,
  PopularGames,
  RankingGame,
  SimilarGamesRanking,
  StoredGameDetails,
  StoredSimilarGame,
  UpsertGameInput,
} from '@domain/entities/game.entity'
import type {
  FindGameBySlugInput,
  FindListedSimilarGamesInput,
  FindCatalogPageInput,
  FindPopularGamesInput,
  IGameRepository,
  SearchGamesInput,
} from '@domain/repositories/game.repository'

export function createMockGame(overrides?: Partial<Game>): Game {
  return {
    id: 'game-uuid-1',
    name: 'League of Legends',
    slug: 'league-of-legends',
    igdbId: null,
    genres: [{ slug: 'moba', name: 'MOBA' }],
    aliases: ['lol'],
    platforms: [],
    coverUrl: 'https://images.igdb.com/lol/cover.jpg',
    thumbnailUrl: 'https://images.igdb.com/lol/thumb.jpg',
    popularity: 0,
    listed: true,
    featuredRank: null,
    minPlayers: 2,
    maxPlayers: 5,
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
    ...overrides,
  }
}

/** Details with nothing in them; override only what the test cares about. */
export function createMockGameDetails(overrides?: Partial<GameDetails>): GameDetails {
  return {
    summary: null,
    releaseDate: null,
    developers: [],
    gameModes: [],
    perspectives: [],
    screenshots: [],
    trailerVideoId: null,
    links: { officialSite: null, steam: null },
    similarIgdbIds: [],
    ...overrides,
  }
}

export function createMockStoredGameDetails(
  overrides?: Partial<StoredGameDetails>
): StoredGameDetails {
  return { ...createMockGameDetails(), similarGameIds: [], ...overrides }
}

export function createMockRankingGame(overrides?: Partial<RankingGame>): RankingGame {
  return {
    id: 'game-uuid-1',
    igdbId: null,
    slug: 'league-of-legends',
    popularity: 0,
    genres: [{ slug: 'moba', name: 'MOBA' }],
    gameModes: [],
    perspectives: [],
    similarIgdbIds: [],
    ...overrides,
  }
}

export function createMockStoredSimilarGame(
  overrides?: Partial<StoredSimilarGame>
): StoredSimilarGame {
  return {
    id: 'game-uuid-1',
    name: 'League of Legends',
    slug: 'league-of-legends',
    coverUrl: 'https://images.igdb.com/lol/cover.jpg',
    openSquadCount: 0,
    ...overrides,
  }
}

export type MockGameRepository = {
  [K in Exclude<keyof IGameRepository, 'runInTransaction'>]: Mock<IGameRepository[K]>
} & {
  // The generic signature must survive the mock: use cases type the callback
  // result, so a plain Mock would widen it to unknown.
  runInTransaction: IGameRepository['runInTransaction'] & Mock<IGameRepository['runInTransaction']>
}

export function createMockGameRepository(): MockGameRepository {
  const repository: MockGameRepository = {
    findById: vi.fn<(id: string) => Promise<Game | null>>().mockResolvedValue(null),
    findCatalogEntries: vi.fn<() => Promise<CatalogEntry[]>>().mockResolvedValue([]),
    search: vi.fn<(input: SearchGamesInput) => Promise<SearchedGame[]>>().mockResolvedValue([]),
    findPopular: vi
      .fn<(input: FindPopularGamesInput) => Promise<PopularGames>>()
      .mockResolvedValue({ totalGames: 0, games: [] }),
    findCatalogPage: vi
      .fn<(input: FindCatalogPageInput) => Promise<CatalogPage>>()
      .mockResolvedValue({ totalGames: 0, total: 0, games: [] }),
    findBySlug: vi
      .fn<(input: FindGameBySlugInput) => Promise<PopularGame[]>>()
      .mockResolvedValue([]),
    findDetails: vi
      .fn<(gameId: string) => Promise<StoredGameDetails | null>>()
      .mockResolvedValue(null),
    findListedSimilarGames: vi
      .fn<(input: FindListedSimilarGamesInput) => Promise<StoredSimilarGame[]>>()
      .mockResolvedValue([]),
    findRankingGames: vi.fn<() => Promise<RankingGame[]>>().mockResolvedValue([]),
    replaceSimilarGames: vi
      .fn<(rankings: readonly SimilarGamesRanking[]) => Promise<void>>()
      .mockResolvedValue(undefined),
    countListed: vi.fn<() => Promise<number>>().mockResolvedValue(0),
    upsertByIgdbId: vi.fn<(input: UpsertGameInput) => Promise<Game>>().mockImplementation((input) =>
      Promise.resolve(
        createMockGame({
          igdbId: input.igdbId,
          name: input.name,
          slug: input.slug,
          genres: input.genres,
          aliases: [...input.aliases],
          platforms: input.platforms,
          coverUrl: input.coverUrl,
          thumbnailUrl: input.thumbnailUrl,
          popularity: input.popularity,
          minPlayers: input.minPlayers,
          maxPlayers: input.maxPlayers,
          featuredRank: input.featuredRank,
        })
      )
    ),
    delistByIgdbIds: vi.fn<(igdbIds: readonly number[]) => Promise<number>>().mockResolvedValue(0),
    relistByIgdbIds: vi.fn<(igdbIds: readonly number[]) => Promise<number>>().mockResolvedValue(0),
    acquireCatalogImportLock: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    runInTransaction: vi.fn() as unknown as MockGameRepository['runInTransaction'],
  }

  repository.runInTransaction.mockImplementation((work) => work(repository))

  return repository
}
