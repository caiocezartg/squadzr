import { describe, expect, it } from 'vitest'
import { publicRoomSchema, roomMemberSchema, roomSchema } from '@squadzr/schemas'
import { createMockGame, createMockRoom, createMockRoomMember } from '@test/mocks'
import { toMemberRoom, toPublicRoom, toRoomMemberDto } from './room.projection'

const ROOM_ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6'
const GAME_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const INVITE = 'https://discord.gg/squadzr'
const CALL_ID = '1234567890123456'

const game = createMockGame({ id: GAME_ID })

const readyRoom = createMockRoom({
  id: ROOM_ID,
  gameId: GAME_ID,
  game,
  discordLink: INVITE,
  discordCall: { id: CALL_ID, name: 'Ranked call' },
  readyAt: new Date('2024-01-02T10:00:00.000Z'),
  lastActivityAt: new Date('2024-01-02T09:59:59.000Z'),
  createdAt: new Date('2024-01-01T08:30:00.000Z'),
  updatedAt: new Date('2024-01-01T09:45:00.000Z'),
})

describe('toPublicRoom', () => {
  it('keeps the catalog fields and serializes dates as ISO strings', () => {
    expect(toPublicRoom(readyRoom)).toEqual({
      id: ROOM_ID,
      code: 'ABC123',
      name: 'Test Room',
      hostId: 'user-uuid-1',
      gameId: GAME_ID,
      game: {
        id: GAME_ID,
        name: game.name,
        slug: game.slug,
        genres: [{ slug: 'moba', name: 'MOBA' }],
        aliases: ['lol'],
        coverUrl: game.coverUrl,
        coverThumbUrl: game.thumbnailUrl,
      },
      maxPlayers: 5,
      tags: [],
      language: 'pt-br',
      platform: null,
      memberPreview: [],
      createdAt: '2024-01-01T08:30:00.000Z',
      updatedAt: '2024-01-01T09:45:00.000Z',
    })
  })

  it('never carries the Discord invite or the internal lifecycle timestamps', () => {
    const projection = toPublicRoom(readyRoom)

    expect(JSON.stringify(projection)).not.toContain(INVITE)
    expect(JSON.stringify(projection)).not.toContain('Ranked call')
    expect(projection).not.toHaveProperty('discordLink')
    expect(projection).not.toHaveProperty('discordCall')
    expect(projection).not.toHaveProperty('readyAt')
    expect(projection).not.toHaveProperty('lastActivityAt')
  })

  it('carries the member preview entries and nothing else about the roster', () => {
    const projection = toPublicRoom(
      createMockRoom({
        id: ROOM_ID,
        gameId: GAME_ID,
        game,
        memberPreview: [
          { id: 'host', name: 'Host', image: 'https://cdn.test/host.png' },
          { id: 'guest', name: 'Guest', image: null },
        ],
      })
    )

    expect(projection.memberPreview).toEqual([
      { id: 'host', name: 'Host', image: 'https://cdn.test/host.png' },
      { id: 'guest', name: 'Guest', image: null },
    ])
    expect(projection).not.toHaveProperty('players')
    expect(publicRoomSchema.parse(projection)).toEqual(projection)
  })

  it('includes memberCount and isMember only when the room carries them', () => {
    expect(toPublicRoom(readyRoom)).not.toHaveProperty('memberCount')
    expect(toPublicRoom(readyRoom)).not.toHaveProperty('isMember')
    expect(toPublicRoom({ ...readyRoom, memberCount: 3, isMember: false })).toMatchObject({
      memberCount: 3,
      isMember: false,
    })
  })

  it('carries the Game summary next to gameId, with thumbnailUrl as coverThumbUrl', () => {
    const projection = toPublicRoom(readyRoom)

    expect(projection.game).toEqual({
      id: GAME_ID,
      name: game.name,
      slug: game.slug,
      genres: [{ slug: 'moba', name: 'MOBA' }],
      aliases: ['lol'],
      coverUrl: game.coverUrl,
      coverThumbUrl: game.thumbnailUrl,
    })
    expect(projection.game.coverThumbUrl).not.toBe(projection.game.coverUrl)
  })

  it('carries the Game aliases as stored, as a copy the domain entity cannot be changed through', () => {
    const aliased = createMockGame({ id: GAME_ID, aliases: ['cs2', 'counter strike'] })
    const projection = toPublicRoom({ ...readyRoom, game: aliased })

    expect(projection.game.aliases).toEqual(['cs2', 'counter strike'])
    expect(projection.game.aliases).not.toBe(aliased.aliases)
    expect(
      toPublicRoom({ ...readyRoom, game: createMockGame({ aliases: [] }) }).game.aliases
    ).toEqual([])
  })

  it('carries the chosen platform, or null when the Squad has none', () => {
    expect(toPublicRoom({ ...readyRoom, platform: 'ps5' }).platform).toBe('ps5')
    expect(toPublicRoom(readyRoom).platform).toBeNull()
    expect(toMemberRoom({ ...readyRoom, platform: 'switch-2' }).platform).toBe('switch-2')
  })

  it('satisfies the shared public room contract', () => {
    const projection = toPublicRoom(readyRoom)

    expect(publicRoomSchema.parse(projection)).toEqual(projection)
  })
})

describe('toMemberRoom', () => {
  const openRoom = { ...readyRoom, readyAt: null }

  it('adds the Discord invite and the name of the Voice Call to a Ready Squad', () => {
    const projection = toMemberRoom(readyRoom)

    expect(projection).toEqual({
      ...toPublicRoom(readyRoom),
      discordLink: INVITE,
      discordCall: { name: 'Ranked call' },
    })
    expect(roomSchema.parse(projection)).toEqual(projection)
  })

  it('keeps discordLink null for an Open Squad, for host and member alike, while keeping the Voice Call', () => {
    for (const room of [
      { ...openRoom, hostId: 'host-1', isMember: true },
      { ...openRoom, hostId: 'other-host', isMember: true },
    ]) {
      const projection = toMemberRoom(room)

      expect(projection).toEqual({
        ...toPublicRoom(room),
        discordLink: null,
        discordCall: { name: 'Ranked call' },
      })
      expect(JSON.stringify(projection)).not.toContain(INVITE)
      expect(roomSchema.parse(projection)).toEqual(projection)
    }
  })

  it('never carries the id of the Voice Call', () => {
    expect(JSON.stringify(toMemberRoom(readyRoom))).not.toContain(CALL_ID)
    expect(JSON.stringify(toMemberRoom(openRoom))).not.toContain(CALL_ID)
  })

  it('carries a null call for a Squad that predates calls', () => {
    const projection = toMemberRoom({ ...readyRoom, discordCall: null })

    expect(projection.discordCall).toBeNull()
    expect(roomSchema.parse(projection)).toEqual(projection)
  })
})

describe('toRoomMemberDto', () => {
  it('serializes joinedAt as an ISO string', () => {
    const member = createMockRoomMember({
      id: '9b2f7a1e-4c3d-4e5f-8a6b-1c2d3e4f5a6b',
      roomId: ROOM_ID,
      joinedAt: new Date('2024-01-01T08:31:00.000Z'),
    })

    const dto = toRoomMemberDto(member)

    expect(dto.joinedAt).toBe('2024-01-01T08:31:00.000Z')
    expect(roomMemberSchema.parse(dto)).toEqual(dto)
  })
})
