import { and, asc, eq, inArray, or } from 'drizzle-orm'
import type { UserRole } from '@squadzr/schemas'
import type {
  DeleteAccountOutcome,
  IAccountRepository,
  SquadReference,
} from '@domain/repositories/account.repository'
import type { Clock } from '@domain/services/clock.interface'
import type { Database } from '@infrastructure/database/drizzle'
import { user } from '@infrastructure/database/schema/auth'
import { roomMembers } from '@infrastructure/database/schema/room-members'
import { rooms, type RoomRow } from '@infrastructure/database/schema/rooms'
import { isDeadlock } from './deadlock'
import { validOpenRoomCondition } from './open-room-rules'
import type { DatabaseTransaction } from './user-lock'

const DELETE_MAX_ATTEMPTS = 3

/** The person got into another Squad before their row was locked, so that Squad is not locked. */
class SquadsChangedError extends Error {
  constructor() {
    super('The Squads of the account changed while it was being deleted')
  }
}

export class DrizzleAccountRepository implements IAccountRepository {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock
  ) {}

  async delete(userId: string): Promise<DeleteAccountOutcome> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.deleteOnce(userId)
      } catch (error) {
        const restarts = error instanceof SquadsChangedError || isDeadlock(error)
        if (attempt >= DELETE_MAX_ATTEMPTS || !restarts) throw error
      }
    }
  }

  private deleteOnce(userId: string): Promise<DeleteAccountOutcome> {
    return this.db.transaction(async (tx) => {
      const knownIds = await findSquadIds(tx, userId)
      const lockedRooms = await lockRooms(tx, knownIds)
      const role = await lockUserForDeletion(tx, userId)
      if (role === null) return { status: 'not_found' }

      // Locking the new Squad now, with the user row held, could deadlock with a join: start over instead.
      const currentIds = await findSquadIds(tx, userId)
      if (currentIds.some((id) => !knownIds.includes(id))) throw new SquadsChangedError()

      if (role === 'owner') return { status: 'owner' }

      const hosted = lockedRooms.filter((room) => room.hostId === userId)
      const joined = lockedRooms.filter(
        (room) => room.hostId !== userId && currentIds.includes(room.id)
      )

      await deleteRooms(tx, hosted)
      await leaveRooms(tx, { userId, joined, now: this.clock.now() })
      await tx.delete(user).where(eq(user.id, userId))

      return {
        status: 'deleted',
        deletedSquads: hosted.map(toSquadReference),
        updatedSquads: joined.map(toSquadReference),
      }
    })
  }
}

function toSquadReference(room: RoomRow): SquadReference {
  return { roomId: room.id, roomCode: room.code }
}

/** Every Squad the person hosts or belongs to, whatever its state. */
async function findSquadIds(tx: DatabaseTransaction, userId: string): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ id: rooms.id })
    .from(rooms)
    .leftJoin(roomMembers, eq(roomMembers.roomId, rooms.id))
    .where(or(eq(rooms.hostId, userId), eq(roomMembers.userId, userId)))
  return rows.map((row) => row.id)
}

async function lockRooms(tx: DatabaseTransaction, roomIds: readonly string[]): Promise<RoomRow[]> {
  if (roomIds.length === 0) return []
  return tx
    .select()
    .from(rooms)
    .where(inArray(rooms.id, [...roomIds]))
    .orderBy(asc(rooms.id))
    .for('update')
}

/** The role read under the lock, or null when the person is gone. */
async function lockUserForDeletion(
  tx: DatabaseTransaction,
  userId: string
): Promise<UserRole | null> {
  const [row] = await tx
    .select({ role: user.role })
    .from(user)
    .where(eq(user.id, userId))
    .for('update')
  return row?.role ?? null
}

/** Their Memberships and Chat Messages cascade. */
async function deleteRooms(tx: DatabaseTransaction, hosted: readonly RoomRow[]): Promise<void> {
  if (hosted.length === 0) return
  await tx.delete(rooms).where(
    inArray(
      rooms.id,
      hosted.map((room) => room.id)
    )
  )
}

/**
 * Only a valid Open Squad advances: a Ready one keeps its timestamps, and advancing an expired one that
 * the cleanup has not deleted yet would reopen it.
 */
async function leaveRooms(
  tx: DatabaseTransaction,
  { userId, joined, now }: { userId: string; joined: readonly RoomRow[]; now: Date }
): Promise<void> {
  if (joined.length === 0) return
  const joinedIds = joined.map((room) => room.id)
  await tx
    .delete(roomMembers)
    .where(and(eq(roomMembers.userId, userId), inArray(roomMembers.roomId, joinedIds)))
  await tx
    .update(rooms)
    .set({ lastActivityAt: now, updatedAt: now })
    .where(and(inArray(rooms.id, joinedIds), validOpenRoomCondition(now)))
}
