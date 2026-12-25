import { beforeEach, describe, expect, it } from 'vitest'
import {
  createMockCatalogImportRunRepository,
  createMockClock,
  FIXED_NOW,
  type MockCatalogImportRunRepository,
} from '@test/mocks'
import { ListCatalogImportRunsUseCase } from './list-catalog-import-runs.use-case'

const DAY = 24 * 60 * 60 * 1000

let runs: MockCatalogImportRunRepository
let useCase: ListCatalogImportRunsUseCase

beforeEach(() => {
  runs = createMockCatalogImportRunRepository()
  useCase = new ListCatalogImportRunsUseCase(runs, createMockClock())
})

describe('ListCatalogImportRunsUseCase', () => {
  it('is available again at exactly 24 hours', async () => {
    runs.findLatestManualRequestedAt.mockResolvedValue(new Date(FIXED_NOW.getTime() - DAY))

    const output = await useCase.execute({ page: 1 })

    expect(output.manualRun).toEqual({ available: true })
  })
})
