import type { Game, GameDetails, PopularGame, SimilarGame } from '@domain/entities/game.entity'
import type { IGameRepository } from '@domain/repositories/game.repository'
import type { Clock } from '@domain/services/clock.interface'
import { GameNotFoundError } from '@application/errors'
import { byPopularityThenId } from '@application/use-cases/game/popularity-order'
import { pickSimilarGames } from '@application/use-cases/game/similar-games'

export interface GetGameBySlugInput {
  readonly slug: string
}

/** The stored details, with the similar games in place of the source's ids. */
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
  const listed = candidates.filter(({ game }) => game.listed)
  return listed.sort((left, right) => byPopularityThenId(left.game, right.game))[0] ?? null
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

    const details = await this.readDetails(game.game, now)
    return { game, ...(details && { details }) }
  }

  private async readDetails(game: Game, now: Date): Promise<ResolvedGameDetails | null> {
    const stored = await this.gameRepository.findDetails(game.id)
    if (!stored) return null

    const { similarIgdbIds, ...details } = stored
    const listed = await this.gameRepository.findSimilarCandidates({ now })
    const reference = {
      id: game.id,
      genres: game.genres,
      gameModes: stored.gameModes,
      perspectives: stored.perspectives,
      similarIgdbIds,
    }

    return { ...details, similarGames: pickSimilarGames(reference, listed) }
  }
}
