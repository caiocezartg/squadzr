import { beforeEach, describe, expect, it } from 'vitest'
import { CHAT } from '@squadzr/schemas'
import {
  createMockChatMessageRepository,
  createMockChatMessageView,
  createMockClock,
  createMockRoom,
  createMockRoomMember,
  createMockRoomMemberRepository,
  createMockRoomRepository,
} from '@test/mocks'
import { ListChatMessagesUseCase } from './list-chat-messages.use-case'

const NOW = new Date('2026-01-01T00:00:00.000Z')

function messages(count: number) {
  // Newest first, as the repository returns them.
  return Array.from({ length: count }, (_, index) =>
    createMockChatMessageView({
      id: `00000000-0000-4000-8000-${String(count - index).padStart(12, '0')}`,
      body: `message ${count - index}`,
    })
  )
}

describe('ListChatMessagesUseCase', () => {
  let chats: ReturnType<typeof createMockChatMessageRepository>
  let rooms: ReturnType<typeof createMockRoomRepository>
  let members: ReturnType<typeof createMockRoomMemberRepository>
  let useCase: ListChatMessagesUseCase

  beforeEach(() => {
    chats = createMockChatMessageRepository()
    rooms = createMockRoomRepository()
    members = createMockRoomMemberRepository()
    useCase = new ListChatMessagesUseCase(chats, rooms, members, createMockClock(NOW))
    rooms.findByCode.mockResolvedValue(
      createMockRoom({ code: 'ABC123', lastActivityAt: NOW, createdAt: NOW })
    )
    members.findByRoomAndUser.mockResolvedValue(createMockRoomMember({ userId: 'viewer' }))
  })

  it('reports no more history on exactly one page', async () => {
    chats.listByRoom.mockResolvedValue(messages(CHAT.HISTORY_PAGE_SIZE))

    const result = await useCase.execute({ code: 'ABC123', viewerId: 'viewer' })

    expect(result.items).toHaveLength(CHAT.HISTORY_PAGE_SIZE)
    expect(result.hasMore).toBe(false)
  })
})
