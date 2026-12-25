/** `room_ready` payload of the HTTP or domain shape; throws otherwise. */
export function roomReadyPayload<T extends { readonly type: string; readonly payload: unknown }>(
  notification: T | undefined
): Extract<T, { type: 'room_ready' }>['payload'] {
  if (notification?.type !== 'room_ready') {
    throw new Error(`Expected a room_ready notification, got ${notification?.type ?? 'none'}`)
  }
  return notification.payload as Extract<T, { type: 'room_ready' }>['payload']
}
