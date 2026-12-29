import type { FastifyReply } from 'fastify'
import { describe, expect, it, vi } from 'vitest'
import { UserController, type UserControllerDeps } from './user.controller'

describe('UserController.deleteMe', () => {
  it('closes the sockets of the person only after the response is sent', async () => {
    const sent = Promise.withResolvers<void>()
    const closeAll = vi.fn<(userId: string) => void>()
    const controller = new UserController({
      deleteAccountUseCase: {
        execute: () => Promise.resolve({ deletedSquads: [], updatedSquads: [] }),
      },
      connections: { closeAll },
      expiredSessionCookies: () => Promise.resolve([]),
    } as unknown as UserControllerDeps)
    const send = vi.fn(() => sent.promise)

    const handled = controller.deleteMe(
      {
        userId: 'ana',
        query: { expectedUserId: 'ana' },
        server: { log: { info: vi.fn() } },
      } as unknown as Parameters<UserController['deleteMe']>[0],
      { header: vi.fn(), send } as unknown as FastifyReply
    )
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce())
    await Promise.resolve()
    expect(closeAll).not.toHaveBeenCalled()

    sent.resolve()
    await handled
    expect(closeAll.mock.calls).toEqual([['ana']])
  })
})
