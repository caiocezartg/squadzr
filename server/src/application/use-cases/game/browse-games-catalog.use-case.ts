import type { CatalogPage } from '@domain/entities/game.entity'
import type { FindCatalogPageInput, IGameRepository } from '@domain/repositories/game.repository'
import type { Clock } from '@domain/services/clock.interface'

export type BrowseGamesCatalogInput = Omit<FindCatalogPageInput, 'now'>

export interface IBrowseGamesCatalogUseCase {
  execute(input: BrowseGamesCatalogInput): Promise<CatalogPage>
}

export class BrowseGamesCatalogUseCase implements IBrowseGamesCatalogUseCase {
  constructor(
    private readonly gameRepository: IGameRepository,
    private readonly clock: Clock
  ) {}

  async execute(input: BrowseGamesCatalogInput): Promise<CatalogPage> {
    // The Open Room window is measured at one instant for the filter, the order and the counts.
    return this.gameRepository.findCatalogPage({ ...input, now: this.clock.now() })
  }
}
