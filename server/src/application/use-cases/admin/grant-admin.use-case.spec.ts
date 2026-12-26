import { beforeEach, describe, expect, it } from 'vitest'
import { GrantAdminUseCase } from './grant-admin.use-case'
import { createMockUser, createMockUserRepository } from '@test/mocks'
import { createMockClock } from '@test/mocks/clock.mock'

describe('GrantAdminUseCase', () => {
  const now = new Date('2026-11-04T09:00:00.000Z')
  let repository: ReturnType<typeof createMockUserRepository>
  let useCase: GrantAdminUseCase

  beforeEach(() => {
    repository = createMockUserRepository()
    useCase = new GrantAdminUseCase(repository, createMockClock(now))
  })

  it('reports a person who lost the race as not granted', async () => {
    repository.findByIdOrDiscordId.mockResolvedValue(createMockUser({ role: 'user' }))
    repository.grantRole.mockResolvedValue('unchanged')

    expect((await useCase.execute({ identifier: 'user-1' })).granted).toBe(false)
  })
})
