import { describe, expect, it } from 'vitest'
import { SubscribeRealtimeSnapshotUseCase } from './subscribe-realtime-snapshot.use-case'
import { GetRoomByCodeUseCase } from './get-room-by-code.use-case'
import {
  createMockRoom,
  createMockRoomMember,
  createMockRoomRepository,
  createMockRoomMemberRepository,
  createMockUser,
  createMockUserRepository,
} from '@test/mocks'
import { FakeClock } from '@test/harness/clock'

const NOW = new Date('2026-01-01T00:00:00Z')

function setup() {
  const clock = new FakeClock(NOW)
  const rooms = createMockRoomRepository()
  const members = createMockRoomMemberRepository()
  const users = createMockUserRepository()
  const room = createMockRoom({ createdAt: NOW, lastActivityAt: NOW })
  const member = createMockRoomMember({ roomId: room.id, userId: room.hostId })
  rooms.findByCode.mockResolvedValue(room)
  members.findByRoomAndUser.mockResolvedValue(member)
  members.findByRoomId.mockResolvedValue([member])
  users.findByIds.mockResolvedValue([createMockUser({ id: room.hostId })])
  return {
    clock,
    rooms,
    members,
    users,
    room,
    useCase: new SubscribeRealtimeSnapshotUseCase(
      new GetRoomByCodeUseCase(rooms, members, users, clock)
    ),
  }
}

describe('realtime snapshot access', () => {
  it('allows members until the exact Ready Room retention deadline', async () => {
    const { useCase, rooms, room, clock } = setup()
    rooms.findByCode.mockResolvedValue({ ...room, readyAt: NOW })
    clock.advance(60 * 60_000 - 1)
    expect(await useCase.execute({ code: 'ABC123', userId: room.hostId })).toMatchObject({
      userId: room.hostId,
      expiresAt: new Date(NOW.getTime() + 60 * 60_000),
      players: [expect.objectContaining({ id: room.hostId, isHost: true })],
    })
    clock.advance(1)
    await expect(useCase.execute({ code: 'ABC123', userId: room.hostId })).rejects.toMatchObject({
      code: 'ROOM_NOT_FOUND',
    })
  })
})
