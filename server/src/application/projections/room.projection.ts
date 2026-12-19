import type { PublicRoomDto, RoomDto, RoomMemberDto } from '@squadzr/schemas'
import type { Room } from '@domain/entities/room.entity'
import type { RoomMember } from '@domain/entities/room-member.entity'
import { toGameSummaryDto } from './game.projection'

/**
 * Public projection of a room, for the catalog and guest realtime events.
 * Fields are listed one by one so the Discord invite and any future private
 * field stay out unless they are added here on purpose. The member preview is
 * the most it says about the roster: never the full roster or the invite.
 */
export function toPublicRoom(room: Room): PublicRoomDto {
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    hostId: room.hostId,
    gameId: room.gameId,
    game: toGameSummaryDto(room.game),
    maxPlayers: room.maxPlayers,
    tags: room.tags,
    language: room.language,
    platform: room.platform,
    ...(room.memberCount !== undefined && { memberCount: room.memberCount }),
    memberPreview: room.memberPreview.map(({ id, name, image }) => ({ id, name, image })),
    ...(room.isMember !== undefined && { isMember: room.isMember }),
    createdAt: room.createdAt.toISOString(),
    updatedAt: room.updatedAt.toISOString(),
  }
}

/**
 * Private projection of a room: only for authenticated members of that room. The Discord invite
 * stays null until the Squad is Ready (`readyAt` set), for the host too. It carries the call's
 * name and never its id: the invite already lands in the call.
 */
export function toMemberRoom(room: Room): RoomDto {
  return {
    ...toPublicRoom(room),
    discordLink: room.readyAt ? room.discordLink : null,
    discordCall: room.discordCall && { name: room.discordCall.name },
  }
}

export function toRoomMemberDto(member: RoomMember): RoomMemberDto {
  return {
    id: member.id,
    roomId: member.roomId,
    userId: member.userId,
    joinedAt: member.joinedAt.toISOString(),
  }
}
