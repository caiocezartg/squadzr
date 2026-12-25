import { beforeEach, describe, expect, it } from 'vitest'
import { CatalogImportManualLimitError } from '@application/errors'
import {
  createMockCatalogImportRunRepository,
  createMockClock,
  FIXED_NOW,
  type MockCatalogImportRunRepository,
  type MockClock,
} from '@test/mocks'
import { RequestCatalogImportRunUseCase } from './request-catalog-import-run.use-case'

const DAY = 24 * 60 * 60 * 1000
const ACTOR = { id: 'admin-1', name: 'Ada' }

let runs: MockCatalogImportRunRepository
let clock: MockClock

function build(importConfigured = true): RequestCatalogImportRunUseCase {
  return new RequestCatalogImportRunUseCase(runs, clock, importConfigured)
}

beforeEach(() => {
  runs = createMockCatalogImportRunRepository()
  clock = createMockClock()
})

describe('RequestCatalogImportRunUseCase', () => {
  it('refuses inside 24 hours of the last manual request and says when it is available again', async () => {
    const lastRequestedAt = new Date(FIXED_NOW.getTime() - 3_600_000)
    runs.requestManual.mockResolvedValue({ status: 'limit', lastRequestedAt })

    const error = await build()
      .execute({ actor: ACTOR })
      .catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(CatalogImportManualLimitError)
    expect((error as CatalogImportManualLimitError).availableAt).toEqual(
      new Date(lastRequestedAt.getTime() + DAY)
    )
  })
})
