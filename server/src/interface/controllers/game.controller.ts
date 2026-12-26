import type { FastifyReply, FastifyRequest } from 'fastify'
import type {
  gameIdParamSchema,
  gameSlugParamSchema,
  gamesCatalogQuerySchema,
  gamesQuerySchema,
  popularGamesQuerySchema,
} from '@squadzr/schemas'
import type { IBrowseGamesCatalogUseCase } from '@application/use-cases/game/browse-games-catalog.use-case'
import type { IListGamesUseCase } from '@application/use-cases/game/list-games.use-case'
import type { IGetGameUseCase } from '@application/use-cases/game/get-game.use-case'
import type { IGetGameBySlugUseCase } from '@application/use-cases/game/get-game-by-slug.use-case'
import type { IGetPopularGamesUseCase } from '@application/use-cases/game/get-popular-games.use-case'
import {
  toCatalogGameDto,
  toGameDetailsDto,
  toGameDto,
  toPopularGameDto,
  toSearchedGameDto,
} from '@application/projections'
import type { z } from 'zod'

export interface GameControllerDeps {
  readonly listGamesUseCase: IListGamesUseCase
  readonly getGameUseCase: IGetGameUseCase
  readonly getGameBySlugUseCase: IGetGameBySlugUseCase
  readonly getPopularGamesUseCase: IGetPopularGamesUseCase
  readonly browseGamesCatalogUseCase: IBrowseGamesCatalogUseCase
}

export class GameController {
  constructor(private readonly deps: GameControllerDeps) {}

  async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof gamesQuerySchema> }>,
    reply: FastifyReply
  ): Promise<void> {
    const result = await this.deps.listGamesUseCase.execute({
      search: request.query.search,
      limit: request.query.limit,
    })

    await reply.send({ games: result.games.map(toSearchedGameDto) })
  }

  async getById(
    request: FastifyRequest<{ Params: z.infer<typeof gameIdParamSchema> }>,
    reply: FastifyReply
  ): Promise<void> {
    const result = await this.deps.getGameUseCase.execute({ id: request.params.id })

    await reply.send({ game: toGameDto(result.game) })
  }

  async getBySlug(
    request: FastifyRequest<{ Params: z.infer<typeof gameSlugParamSchema> }>,
    reply: FastifyReply
  ): Promise<void> {
    const result = await this.deps.getGameBySlugUseCase.execute({ slug: request.params.slug })

    await reply.send({
      game: toPopularGameDto(result.game),
      ...(result.details && { details: toGameDetailsDto(result.details) }),
    })
  }

  async popular(
    request: FastifyRequest<{ Querystring: z.infer<typeof popularGamesQuerySchema> }>,
    reply: FastifyReply
  ): Promise<void> {
    const result = await this.deps.getPopularGamesUseCase.execute({
      limit: request.query.limit,
    })

    await reply.send({
      totalGames: result.totalGames,
      games: result.games.map(toPopularGameDto),
    })
  }

  async catalog(
    request: FastifyRequest<{ Querystring: z.infer<typeof gamesCatalogQuerySchema> }>,
    reply: FastifyReply
  ): Promise<void> {
    const { openSquads, ...query } = request.query
    const result = await this.deps.browseGamesCatalogUseCase.execute({
      ...query,
      onlyWithOpenSquads: openSquads === 'true',
    })

    await reply.send({
      totalGames: result.totalGames,
      total: result.total,
      games: result.games.map(toCatalogGameDto),
    })
  }
}
