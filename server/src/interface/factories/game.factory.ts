import type { Database } from '@infrastructure/database/drizzle'
import type { Clock } from '@domain/services/clock.interface'
import { DrizzleGameRepository } from '@infrastructure/repositories/drizzle-game.repository'
import { BrowseGamesCatalogUseCase } from '@application/use-cases/game/browse-games-catalog.use-case'
import { ListGamesUseCase } from '@application/use-cases/game/list-games.use-case'
import { GetGameUseCase } from '@application/use-cases/game/get-game.use-case'
import { GetGameBySlugUseCase } from '@application/use-cases/game/get-game-by-slug.use-case'
import { GetPopularGamesUseCase } from '@application/use-cases/game/get-popular-games.use-case'
import { GameController } from '@interface/controllers/game.controller'

export function createGameController(db: Database, clock: Clock) {
  const gameRepository = new DrizzleGameRepository(db, clock)

  const listGamesUseCase = new ListGamesUseCase(gameRepository)
  const getGameUseCase = new GetGameUseCase(gameRepository)
  const getGameBySlugUseCase = new GetGameBySlugUseCase(gameRepository, clock)
  const getPopularGamesUseCase = new GetPopularGamesUseCase(gameRepository, clock)
  const browseGamesCatalogUseCase = new BrowseGamesCatalogUseCase(gameRepository, clock)

  return new GameController({
    listGamesUseCase,
    getGameUseCase,
    getGameBySlugUseCase,
    getPopularGamesUseCase,
    browseGamesCatalogUseCase,
  })
}
