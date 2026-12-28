import type { Room } from '@domain/entities/room.entity'
import type { RoomMember } from '@domain/entities/room-member.entity'
import type { UserNotification } from '@domain/entities/user-notification.entity'
import type { IRoomRepository } from '@domain/repositories/room.repository'
import type { IRoomMemberRepository } from '@domain/repositories/room-member.repository'
import type { IGameRepository } from '@domain/repositories/game.repository'
import type { Clock } from '@domain/services/clock.interface'
import type { SquadDeparture } from '@domain/services/squad-release'
import {
  RoomNotFoundError,
  RoomFullError,
  RoomJoinLimitReachedError,
  RoomReadyError,
  UserNotFoundError,
} from '@application/errors'
import { buildRoomReadyNotifications } from './helpers/room-ready-notifications'
import { buildSquadReleaseNotifications } from './helpers/squad-release-notifications'
import { findUnexpiredRoomByCode } from './helpers/find-unexpired-room-by-code'
import { ROOM } from '@config/constants'

export interface JoinRoomInput {
  readonly code: string
  readonly userId: string
}

export interface JoinRoomOutput {
  readonly room: Room
  readonly roomMember: RoomMember
  readonly memberCount: number
  /** True when this join produced the single transition to Ready. */
  readonly isRoomNowFull: boolean
  /** Persisted by the join transaction; pushed best-effort after commit. */
  readonly createdNotifications: readonly UserNotification[]
  /** What the Squad Release did to each other Open Squad; empty unless this join made the Squad Ready. */
  readonly departures: readonly SquadDeparture[]
}

export interface IJoinRoomUseCase {
  execute(input: JoinRoomInput): Promise<JoinRoomOutput>
}

export class JoinRoomUseCase implements IJoinRoomUseCase {
  constructor(
    private readonly roomRepository: IRoomRepository,
    private readonly roomMemberRepository: IRoomMemberRepository,
    private readonly gameRepository: IGameRepository,
    private readonly clock: Clock
  ) {}

  async execute(input: JoinRoomInput): Promise<JoinRoomOutput> {
    const room = await findUnexpiredRoomByCode(this.roomRepository, this.clock, input.code)
    if (!room) {
      throw new RoomNotFoundError(input.code)
    }

    // Idempotent for an existing member; no Membership change, no activity change.
    const existingMember = await this.roomMemberRepository.findByRoomAndUser(room.id, input.userId)
    if (existingMember) {
      const memberCount = await this.roomMemberRepository.countByRoomId(room.id)
      return {
        room,
        roomMember: existingMember,
        memberCount,
        isRoomNowFull: false,
        createdNotifications: [],
        departures: [],
      }
    }

    // The game name is stable and read before acquiring a transaction connection.
    // The repository reads the authoritative roster and profiles through tx.
    const game = await this.gameRepository.findById(room.gameId)
    const gameName = game?.name ?? 'Unknown game'
    const gameCoverUrl = game?.coverUrl

    const outcome = await this.roomMemberRepository.joinOpenRoom({
      roomId: room.id,
      userId: input.userId,
      buildReadyNotifications: (authoritativeMembers, users, departures) =>
        buildRoomReadyNotifications({
          room,
          members: authoritativeMembers,
          users,
          gameName,
          departures,
          ...(gameCoverUrl === undefined ? {} : { gameCoverUrl }),
        }),
      buildDepartureNotifications: (departures, users) =>
        buildSquadReleaseNotifications({ departures, users }),
    })

    switch (outcome.status) {
      case 'joined':
        return {
          room,
          roomMember: outcome.member,
          memberCount: outcome.memberCount,
          isRoomNowFull: outcome.becameReady,
          createdNotifications: outcome.notifications,
          departures: outcome.departures,
        }
      case 'full':
        // Capacity is decided before readiness so the seat race loser keeps the ROOM_FULL answer.
        throw new RoomFullError(room.id)
      case 'limit_reached':
        // The count and the insert were decided together under the user lock.
        throw new RoomJoinLimitReachedError(ROOM.JOIN_LIMIT)
      case 'ready':
        throw new RoomReadyError(room.id, 'join')
      case 'expired':
      case 'not_found':
        throw new RoomNotFoundError(input.code)
      case 'user_not_found':
        throw new UserNotFoundError(input.userId)
    }
  }
}
