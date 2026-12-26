import { describe, it, expect, beforeEach } from 'vitest'
import { GetUserUseCase } from './get-user.use-case'
import { UserNotFoundError } from '@application/errors'
import { createMockUserRepository } from '@test/mocks'

describe('GetUserUseCase', () => {
  let useCase: GetUserUseCase
  let mockUserRepository: ReturnType<typeof createMockUserRepository>

  beforeEach(() => {
    mockUserRepository = createMockUserRepository()
    useCase = new GetUserUseCase(mockUserRepository)
  })

  describe('execute', () => {
    it('should throw UserNotFoundError when user not found', async () => {
      mockUserRepository.findById.mockResolvedValue(null)

      const error = await useCase.execute({ id: 'non-existent' }).catch((caught: unknown) => caught)

      expect(error).toBeInstanceOf(UserNotFoundError)
      expect(error).toMatchObject({ code: 'USER_NOT_FOUND', statusCode: 404 })
      expect(mockUserRepository.findById).toHaveBeenCalledWith('non-existent')
    })
  })
})
