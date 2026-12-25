'use client'

import type { UserNotification } from '@/types'
import {
  HostTransferredNotification,
  MemberLeftNotification,
  RoomClosedByAdminNotification,
  RoomClosedNotification,
  RoomReadyNotification,
} from './notification-variants'

export interface NotificationItemProps {
  readonly notification: UserNotification
  /** Both controls wait while a change is in flight. */
  readonly disabled?: boolean | undefined
  /** A plain click opens the notification here; a modified click keeps the browser's own link behaviour. */
  readonly onOpen: () => void
  readonly onDismiss: () => void
}

/**
 * One row per notification type; the tones live in `notification-tone.ts`. This is the only place
 * that tells the types apart.
 */
export function NotificationItem({ notification, ...actions }: NotificationItemProps) {
  switch (notification.type) {
    case 'room_ready':
      return <RoomReadyNotification notification={notification} {...actions} />
    case 'host_transferred':
      return <HostTransferredNotification notification={notification} {...actions} />
    case 'member_left':
      return <MemberLeftNotification notification={notification} {...actions} />
    case 'room_closed':
      return <RoomClosedNotification notification={notification} {...actions} />
    case 'room_closed_by_admin':
      return <RoomClosedByAdminNotification notification={notification} {...actions} />
  }
}
