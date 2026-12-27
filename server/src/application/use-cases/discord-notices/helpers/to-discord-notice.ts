import type { UserNotification } from '@domain/entities/user-notification.entity'
import type { DiscordNotice } from '@domain/services/discord-notice-sender.interface'

/**
 * The Discord Notice of a User Notification, or `null` for a type that stays in the bell. `discordLink` is
 * the invite of the Squad that became Ready, and only its `room_ready` carries it.
 */
export function toDiscordNotice(
  notification: UserNotification,
  discordLink: string | null
): DiscordNotice | null {
  const { payload } = notification
  const squad = { squadName: payload.roomName, gameName: payload.gameName }

  switch (notification.type) {
    case 'room_ready':
      return { type: 'room_ready', ...squad, discordLink }
    case 'host_transferred':
      return { type: 'host_transferred', ...squad, squadCode: payload.roomCode }
    case 'room_closed':
      return { type: 'room_closed', ...squad }
    case 'room_closed_by_admin':
      return { type: 'room_closed_by_admin', ...squad, reason: notification.payload.reason }
    case 'member_left':
      return null
  }
}
