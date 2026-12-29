import { vi, type Mock } from 'vitest'
import type { IAccountRepository } from '@domain/repositories/account.repository'

export type MockAccountRepository = {
  [K in keyof IAccountRepository]: Mock<IAccountRepository[K]>
}

export function createMockAccountRepository(): MockAccountRepository {
  return {
    delete: vi
      .fn<IAccountRepository['delete']>()
      .mockResolvedValue({ status: 'deleted', deletedSquads: [], updatedSquads: [] }),
  }
}
