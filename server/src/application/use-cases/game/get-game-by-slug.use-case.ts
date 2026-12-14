import type { PopularGame } from '@domain/entities/game.entity'
import type { IGameRepository } from '@domain/repositories/game.repository'
import type { Clock } from '@domain/services/clock.interface'
import { GameNotFoundError } from '@application/errors'

export interface GetGameBySlugInput {
  readonly slug: string
}

export interface GetGameBySlugOutput {
  readonly game: PopularGame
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
    const candidates = await this.gameRepository.findBySlug({ slug, now: this.clock.now() })
    const game = pickCanonicalListedGame(candidates)
    if (!game) {
      throw new GameNotFoundError(slug)
    }

    return { game }
  }
}
