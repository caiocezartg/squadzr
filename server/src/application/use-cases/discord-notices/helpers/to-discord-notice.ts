import type { SquadPreviewKey } from '@squadzr/schemas'
import type { Room } from '@domain/entities/room.entity'
import type {
  NotificationSquadPayload,
  UserNotification,
} from '@domain/entities/user-notification.entity'
import type { DiscordNotice } from '@domain/services/discord-notice-sender.interface'
import type { SquadDeparture } from '@domain/services/squad-release'

type ReadySquad = Pick<Room, 'gameId' | 'maxPlayers' | 'language' | 'discordLink'>

/** The Squads the notifications are about, for what a User Notification does not store. */
export interface NotifiedSquads {
  /** The Squad that became Ready. */
  readonly readySquad?: ReadySquad
  /** What its Squad Release did to the other Squads. */
  readonly departures?: readonly SquadDeparture[]
}

/**
 * The Discord Notice of a User Notification, or `null` for a type that stays in the bell. Only the
 * `room_ready` of the Squad that became Ready carries its invite.
 */
export function toDiscordNotice(
  notification: UserNotification,
  { readySquad, departures = [] }: NotifiedSquads
): DiscordNotice | null {
  const { payload } = notification

  switch (notification.type) {
    case 'room_ready':
      return {
        type: 'room_ready',
        ...liveSquad(payload, readySquad ? readyPreview(readySquad) : null),
        discordLink: readySquad?.discordLink ?? null,
      }
    case 'host_transferred': {
      const departure = departures.find(({ roomId }) => roomId === payload.roomId)
      return {
        type: 'host_transferred',
        ...liveSquad(payload, departure ? remainingPreview(departure) : null),
      }
    }
    case 'room_closed':
      return { type: 'room_closed', ...closedSquad(payload) }
    case 'room_closed_by_admin':
      return {
        type: 'room_closed_by_admin',
        ...closedSquad(payload),
        reason: notification.payload.reason,
      }
    case 'member_left':
      return null
  }
}

function liveSquad(payload: NotificationSquadPayload, preview: SquadPreviewKey | null) {
  return {
    squadName: payload.roomName,
    gameName: payload.gameName,
    squadCode: payload.roomCode,
    preview,
  }
}

function closedSquad(payload: NotificationSquadPayload) {
  return {
    squadName: payload.roomName,
    gameName: payload.gameName,
    gameCoverUrl: payload.gameCoverUrl ?? null,
  }
}

/** Ready means every slot is filled. */
function readyPreview({ gameId, maxPlayers, language }: ReadySquad): SquadPreviewKey {
  return { gameId, filled: maxPlayers, total: maxPlayers, language }
}

/** The slots after the Squad Release took its members out. */
function remainingPreview(departure: SquadDeparture): SquadPreviewKey {
  const { gameId, maxPlayers, language, remainingUserIds } = departure
  return { gameId, filled: remainingUserIds.length, total: maxPlayers, language }
}
