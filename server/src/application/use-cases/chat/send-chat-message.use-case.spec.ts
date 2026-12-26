import { beforeEach, describe, expect, it } from 'vitest'
import { CHAT } from '@squadzr/schemas'
import { ChatRateLimitedError, NotRoomMemberError } from '@application/errors'
import {
  createMockChatMessageRepository,
  createMockClock,
  createMockRoom,
  createMockRoomMember,
  createMockRoomMemberRepository,
  createMockRoomRepository,
} from '@test/mocks'
import { SendChatMessageUseCase } from './send-chat-message.use-case'

const NOW = new Date('2026-01-01T00:00:00.000Z')
const ID = '0b7a6a3e-5f43-4f0b-8f4a-0d3f1c9a2b11'
const INPUT = { code: 'ABC123', authorId: 'author', id: ID, body: 'oi' }

describe('SendChatMessageUseCase', () => {
  let chats: ReturnType<typeof createMockChatMessageRepository>
  let rooms: ReturnType<typeof createMockRoomRepository>
  let members: ReturnType<typeof createMockRoomMemberRepository>
  let clock: ReturnType<typeof createMockClock>
  let useCase: SendChatMessageUseCase

  beforeEach(() => {
    chats = createMockChatMessageRepository()
    rooms = createMockRoomRepository()
    members = createMockRoomMemberRepository()
    clock = createMockClock(NOW)
    useCase = new SendChatMessageUseCase(chats, rooms, members, clock)
    rooms.findByCode.mockResolvedValue(
      createMockRoom({ code: 'ABC123', lastActivityAt: NOW, createdAt: NOW })
    )
    members.findByRoomAndUser.mockResolvedValue(createMockRoomMember({ userId: 'author' }))
  })

  it('refuses a send when the repository finds the author is no longer a member', async () => {
    chats.createWithinRate.mockResolvedValue({ kind: 'not_member' })

    await expect(useCase.execute(INPUT)).rejects.toBeInstanceOf(NotRoomMemberError)
  })

  describe('rate rule', () => {
    it('refuses with the time until the freeing message leaves the window', async () => {
      chats.createWithinRate.mockResolvedValue({
        kind: 'rate_limited',
        oldestInWindow: new Date(NOW.getTime() - 4_000),
      })

      const error = await useCase.execute(INPUT).catch((e: unknown) => e)

      expect(error).toBeInstanceOf(ChatRateLimitedError)
      expect(error).toMatchObject({
        statusCode: 429,
        code: 'CHAT_RATE_LIMITED',
        retryAfterMs: 6_000,
      })
    })

    it('waits at least 1ms when the oldest message sits on the window edge', async () => {
      chats.createWithinRate.mockResolvedValue({
        kind: 'rate_limited',
        oldestInWindow: new Date(NOW.getTime() - CHAT.RATE_WINDOW_MS),
      })

      await expect(useCase.execute(INPUT)).rejects.toMatchObject({ retryAfterMs: 1 })
    })

    it('waits the full window when the oldest message was just sent', async () => {
      chats.createWithinRate.mockResolvedValue({ kind: 'rate_limited', oldestInWindow: NOW })

      await expect(useCase.execute(INPUT)).rejects.toMatchObject({ retryAfterMs: 10_000 })
    })
  })
})
