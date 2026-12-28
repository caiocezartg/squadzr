import { beforeEach, describe, expect, it } from 'vitest'
import { OwnerCannotDeleteAccountError, UserNotFoundError } from '@application/errors'
import { createMockAccountRepository } from '@test/mocks'
import { DeleteAccountUseCase } from './delete-account.use-case'

const HOSTED = { roomId: 'room-1', roomCode: 'AAAAAA' }
const JOINED = { roomId: 'room-2', roomCode: 'BBBBBB' }

let accounts: ReturnType<typeof createMockAccountRepository>
let useCase: DeleteAccountUseCase

beforeEach(() => {
  accounts = createMockAccountRepository()
  useCase = new DeleteAccountUseCase(accounts)
})

describe('DeleteAccountUseCase', () => {
  it('deletes the account and returns the Squads to broadcast', async () => {
    accounts.delete.mockResolvedValue({
      status: 'deleted',
      deletedSquads: [HOSTED],
      updatedSquads: [JOINED],
    })

    await expect(useCase.execute({ userId: 'ana' })).resolves.toEqual({
      deletedSquads: [HOSTED],
      updatedSquads: [JOINED],
    })
    expect(accounts.delete.mock.calls).toEqual([['ana']])
  })

  it('refuses the Owner', async () => {
    accounts.delete.mockResolvedValue({ status: 'owner' })

    const attempt = useCase.execute({ userId: 'ana' })

    await expect(attempt).rejects.toBeInstanceOf(OwnerCannotDeleteAccountError)
    await expect(attempt).rejects.toMatchObject({
      code: 'OWNER_CANNOT_DELETE_ACCOUNT',
      statusCode: 422,
    })
  })

  it('answers USER_NOT_FOUND when the account is already gone', async () => {
    accounts.delete.mockResolvedValue({ status: 'not_found' })

    await expect(useCase.execute({ userId: 'ana' })).rejects.toBeInstanceOf(UserNotFoundError)
  })
})
