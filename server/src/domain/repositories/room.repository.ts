import type { NewRoom, Room } from '@domain/entities/room.entity'
import type { RoomMember } from '@domain/entities/room-member.entity'

/** Room and its host Membership, created together in one transaction. */
export interface CreatedRoom {
  /**
   * The inserted row: its Game and member preview are not read back. The create
   * use case already read the Game to validate the input and attaches that
   * summary, and the host's preview entry, to the Room.
   */
  readonly room: Omit<Room, 'game' | 'memberPreview'>
  readonly hostMember: RoomMember
}

export type CreateRoomOutcome =
  | ({ readonly status: 'created' } & CreatedRoom)
  | { readonly status: 'limit_reached' }
  | { readonly status: 'join_limit_reached' }
  /** The host's account was deleted. */
  | { readonly status: 'user_not_found' }

export interface IRoomRepository {
  findByCode(code: string): Promise<Room | null>
  findByIds(ids: readonly string[]): Promise<Room[]>
  /** Open Rooms whose Room Activity is still inside the 24h window, with memberCount. */
  findAvailable(now: Date): Promise<Room[]>
  /** Open Rooms inside the activity window plus Ready Rooms inside their 60min retention. */
  findMyRooms(userId: string, now: Date): Promise<{ hosted: Room[]; joined: Room[] }>
  /**
   * Creates the room and its host Membership in one transaction, stamping Room
   * Activity with the injected clock, read once after the user row lock. The
   * same instant is used for the host-limit cutoff and all creation timestamps.
   * Both per-user limits are decided in that same transaction, in this order:
   * hosting a valid Open Room (`limit_reached`), then holding the maximum of
   * Memberships in valid Open Rooms (`join_limit_reached`). The user row is
   * locked first, then the counts and the insert happen under that lock, so
   * concurrent creations by one host cannot both pass the limit. A creation
   * inserts a brand-new room row and never locks an existing one, so this
   * user-first path cannot cycle with the room-then-user order of
   * `joinOpenRoom`. The capacity arrives resolved.
   */
  create(input: NewRoom): Promise<CreateRoomOutcome>
  /** Rooms whose activity/retention window ended at or before `now`. */
  findExpiredRooms(now: Date): Promise<Room[]>
  /** Deletes the room only if it is still expired at `now`; memberships cascade. */
  deleteExpired(id: string, now: Date): Promise<boolean>
}
