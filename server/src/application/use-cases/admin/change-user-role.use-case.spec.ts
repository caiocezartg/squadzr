import { beforeEach, describe, expect, it } from 'vitest'
import {
  AdminRequiredError,
  CannotChangeOwnRoleError,
  CannotChangeOwnerError,
  RoleChangeForbiddenError,
  UserNotFoundError,
} from '@application/errors'
import type { RoleChangeRefusal } from '@domain/repositories/admin-user.repository'
import {
  createMockAdminUserRepository,
  createMockClock,
  type MockAdminUserRepository,
} from '@test/mocks'
import { ChangeUserRoleUseCase } from './change-user-role.use-case'

// The rules themselves are decided in the repository's transaction (domain/services/role-change.ts and
// tests/integration/admin-users-http.test.ts); this use case maps their outcome.

const NOW = new Date('2026-11-05T12:00:00.000Z')
const input = { actorId: 'admin-1', targetId: 'user-2', role: 'admin' } as const

describe('ChangeUserRoleUseCase', () => {
  let repository: MockAdminUserRepository
  let useCase: ChangeUserRoleUseCase

  beforeEach(() => {
    repository = createMockAdminUserRepository()
    useCase = new ChangeUserRoleUseCase(repository, createMockClock(NOW))
  })

  it.each<[RoleChangeRefusal, new (...args: never[]) => Error]>([
    ['actor_not_admin', AdminRequiredError],
    ['user_not_found', UserNotFoundError],
    ['own_role', CannotChangeOwnRoleError],
    ['target_is_owner', CannotChangeOwnerError],
    ['forbidden', RoleChangeForbiddenError],
  ])('turns the refusal %s into its error', async (reason, errorClass) => {
    repository.changeRole.mockResolvedValue({ status: 'refused', reason })

    await expect(useCase.execute(input)).rejects.toBeInstanceOf(errorClass)
    expect(repository.findById).not.toHaveBeenCalled()
  })

  it('answers unknown user when the person disappears before the answer is read', async () => {
    repository.changeRole.mockResolvedValue({ status: 'changed' })
    repository.findById.mockResolvedValue(null)

    await expect(useCase.execute(input)).rejects.toBeInstanceOf(UserNotFoundError)
  })
})
