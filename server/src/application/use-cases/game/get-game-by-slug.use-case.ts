import type { GameDetails, PopularGame, SimilarGame } from '@domain/entities/game.entity'
import type { IGameRepository } from '@domain/repositories/game.repository'
import type { Clock } from '@domain/services/clock.interface'
import { GameNotFoundError } from '@application/errors'
import { pickSimilarGames } from '@application/use-cases/game/similar-games'

export interface GetGameBySlugInput {
  readonly slug: string
}

/** The stored details with the similar ids resolved into games. */
export type ResolvedGameDetails = Omit<GameDetails, 'similarIgdbIds'> & {
  readonly similarGames: readonly SimilarGame[]
}

export interface GetGameBySlugOutput {
  readonly game: PopularGame
  /** Absent while no Catalog Import has stored details for the Game. */
  readonly details?: ResolvedGameDetails
}

export interface IGetGameBySlugUseCase {
  execute(input: GetGameBySlugInput): Promise<GetGameBySlugOutput>
}

/**
 * Picks the canonical Listed Game among candidates sharing a slug: highest
 * popularity first, then lowest ID. Returns null when none are listed.
 */
function pickCanonicalListedGame(candidates: readonly PopularGame[]): PopularGame | null {
  let winner: PopularGame | null = null

  for (const candidate of candidates) {
    if (!candidate.game.listed) continue
    if (
      winner === null ||
      candidate.game.popularity > winner.game.popularity ||
      (candidate.game.popularity === winner.game.popularity && candidate.game.id < winner.game.id)
    ) {
      winner = candidate
    }
  }

  return winner
}

export class GetGameBySlugUseCase implements IGetGameBySlugUseCase {
  constructor(
    private readonly gameRepository: IGameRepository,
    private readonly clock: Clock
  ) {}

  async execute({ slug }: GetGameBySlugInput): Promise<GetGameBySlugOutput> {
    const now = this.clock.now()
    const candidates = await this.gameRepository.findBySlug({ slug, now })
    const game = pickCanonicalListedGame(candidates)
    if (!game) {
      throw new GameNotFoundError(slug)
    }

    const details = await this.readDetails(game.game.id, now)
    return { game, ...(details && { details }) }
  }

  private async readDetails(gameId: string, now: Date): Promise<ResolvedGameDetails | null> {
    const stored = await this.gameRepository.findDetails(gameId)
    if (!stored) return null

    const { similarIgdbIds, ...details } = stored
    const found = await this.gameRepository.findListedByIgdbIds({ igdbIds: similarIgdbIds, now })

    return { ...details, similarGames: pickSimilarGames(gameId, similarIgdbIds, found) }
  }
}
