import { describe, expect, it, vi } from 'vitest'
import { ADMIN_GAME_CHANGE_NAMES_LIMIT } from '@squadzr/schemas'
import type { IAdminGameRepository } from '@domain/repositories/admin-game.repository'
import {
  createMockCatalogImportRun,
  createMockCatalogImportRunRepository,
} from '@test/mocks/catalog-import-run.repository.mock'
import { GetAdminGamesSummaryUseCase } from './get-admin-games-summary.use-case'

function createAdminGameRepository() {
  return {
    list: vi.fn<IAdminGameRepository['list']>().mockResolvedValue({ games: [], total: 0 }),
    findById: vi.fn<IAdminGameRepository['findById']>().mockResolvedValue(null),
    count: vi
      .fn<IAdminGameRepository['count']>()
      .mockResolvedValue({ listed: 3, delisted: 1, featured: 2 }),
    findChanges: vi.fn<IAdminGameRepository['findChanges']>().mockResolvedValue({
      entered: { total: 1, games: [{ id: 'g1', name: 'New' }] },
      left: { total: 0, games: [] },
    }),
  }
}

describe('GetAdminGamesSummaryUseCase', () => {
  it('reads the changes inside the last finished run’s window, capped to five names', async () => {
    const games = createAdminGameRepository()
    const runs = createMockCatalogImportRunRepository()
    const startedAt = new Date('2026-11-05T04:00:00.000Z')
    const finishedAt = new Date('2026-11-05T04:00:04.000Z')
    runs.findLatestFinished.mockResolvedValue(
      createMockCatalogImportRun({ id: 'run-9', status: 'succeeded', startedAt, finishedAt })
    )

    const output = await new GetAdminGamesSummaryUseCase(games, runs).execute()

    expect(games.findChanges).toHaveBeenCalledWith(
      { from: startedAt, to: finishedAt },
      ADMIN_GAME_CHANGE_NAMES_LIMIT
    )
    expect(output.lastImport).toMatchObject({ runId: 'run-9', status: 'succeeded', finishedAt })
  })
})
