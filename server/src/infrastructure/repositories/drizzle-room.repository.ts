import { randomInt } from 'node:crypto'
import { and, count, desc, eq, gt, inArray, isNotNull, isNull, lte, ne, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { GameSummary } from '@domain/entities/game.entity'
import type { MemberPreview, NewRoom, Room } from '@domain/entities/room.entity'
import type { CreateRoomOutcome, IRoomRepository } from '@domain/repositories/room.repository'
import type { Clock } from '@domain/services/clock.interface'
import type { Database } from '@infrastructure/database/drizzle'
import { games } from '@infrastructure/database/schema/games'
import { rooms, type RoomRow } from '@infrastructure/database/schema/rooms'
import { roomMembers } from '@infrastructure/database/schema/room-members'
import { ROOM } from '@config/constants'
import { openRoomCutoff, validOpenRoomCondition } from './open-room-rules'
import {
  mapCreatedRoomRowToEntity,
  mapRoomMemberRowToEntity,
  mapRoomRowToEntity,
} from './room-mapping'
import { memberPreviewColumn } from './member-preview'
import { countActiveMemberships, countHostedOpenRooms } from './room-limits'
import { lockUserRow } from './user-lock'

/**
 * The Game columns a Squad carries. Selected with the Squad itself, in the same
 * query, so a read never pays one extra lookup per Squad.
 */
const gameSummaryColumns = {
  id: games.id,
  name: games.name,
  slug: games.slug,
  genres: games.genres,
  aliases: games.aliases,
  coverUrl: games.coverUrl,
  thumbnailUrl: games.thumbnailUrl,
} as const

function readyRoomCutoff(now: Date): Date {
  return new Date(now.getTime() - ROOM.READY_ROOM_RETENTION_MS)
}

/** Valid Open Rooms plus Ready Rooms still inside their 60min retention. */
function retainedRoomCondition(now: Date) {
  return or(
    validOpenRoomCondition(now),
    and(isNotNull(rooms.readyAt), gt(rooms.readyAt, readyRoomCutoff(now)))
  )
}

/** Rooms whose activity/retention window ended at or before `now`. */
function expiredRoomCondition(now: Date) {
  return or(
    and(isNotNull(rooms.readyAt), lte(rooms.readyAt, readyRoomCutoff(now))),
    and(isNull(rooms.readyAt), lte(rooms.lastActivityAt, openRoomCutoff(now)))
  )
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let code = ''
  for (let i = 0; i < ROOM.CODE_LENGTH; i++) {
    code += chars.charAt(randomInt(chars.length))
  }
  return code
}

function isUniqueConstraintViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const candidate = error as { code?: string; cause?: unknown }
  return candidate.code === '23505' || isUniqueConstraintViolation(candidate.cause)
}

type MyRoomRow = RoomRow & {
  memberCount: number
  game: GameSummary
  memberPreview: MemberPreview[]
}

function mapMyRoomRow(r: MyRoomRow): Room {
  const { memberCount, game, memberPreview, ...roomRow } = r
  return {
    ...mapRoomRowToEntity(roomRow, game, memberPreview),
    memberCount,
    isMember: true as const,
  }
}

export class DrizzleRoomRepository implements IRoomRepository {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock
  ) {}

  async findByCode(code: string): Promise<Room | null> {
    const result = await this.db
      .select({
        room: rooms,
        game: gameSummaryColumns,
        memberPreview: memberPreviewColumn,
        memberCount: count(roomMembers.id),
      })
      .from(rooms)
      .innerJoin(games, eq(games.id, rooms.gameId))
      .leftJoin(roomMembers, eq(rooms.id, roomMembers.roomId))
      .where(eq(rooms.code, code))
      .groupBy(rooms.id, games.id)
      .limit(1)
    const row = result[0]
    return row
      ? {
          ...mapRoomRowToEntity(row.room, row.game, row.memberPreview),
          memberCount: row.memberCount,
        }
      : null
  }

  async findByIds(ids: readonly string[]): Promise<Room[]> {
    if (ids.length === 0) return []
    const result = await this.db
      .select({ room: rooms, game: gameSummaryColumns, memberPreview: memberPreviewColumn })
      .from(rooms)
      .innerJoin(games, eq(games.id, rooms.gameId))
      .where(inArray(rooms.id, [...ids]))
    return result.map((row) => mapRoomRowToEntity(row.room, row.game, row.memberPreview))
  }

  async findAvailable(now: Date): Promise<Room[]> {
    const result = await this.db
      .select({
        room: rooms,
        game: gameSummaryColumns,
        memberPreview: memberPreviewColumn,
        memberCount: count(roomMembers.id),
      })
      .from(rooms)
      .innerJoin(games, eq(games.id, rooms.gameId))
      .leftJoin(roomMembers, eq(rooms.id, roomMembers.roomId))
      .where(validOpenRoomCondition(now))
      .groupBy(rooms.id, games.id)

    return result.map((row) => ({
      ...mapRoomRowToEntity(row.room, row.game, row.memberPreview),
      memberCount: row.memberCount,
    }))
  }

  async findMyRooms(userId: string, now: Date): Promise<{ hosted: Room[]; joined: Room[] }> {
    const allMembersAlias = alias(roomMembers, 'all_members')
    const userMembershipAlias = alias(roomMembers, 'user_membership')

    const selectFields = {
      id: rooms.id,
      code: rooms.code,
      name: rooms.name,
      hostId: rooms.hostId,
      gameId: rooms.gameId,
      maxPlayers: rooms.maxPlayers,
      discordLink: rooms.discordLink,
      discordCallId: rooms.discordCallId,
      discordCallName: rooms.discordCallName,
      readyAt: rooms.readyAt,
      lastActivityAt: rooms.lastActivityAt,
      tags: rooms.tags,
      language: rooms.language,
      platform: rooms.platform,
      createdAt: rooms.createdAt,
      updatedAt: rooms.updatedAt,
      memberCount: count(allMembersAlias.id),
      game: gameSummaryColumns,
      memberPreview: memberPreviewColumn,
    }

    const condition = retainedRoomCondition(now)

    const [hostedRows, joinedRows] = await Promise.all([
      this.db
        .select(selectFields)
        .from(rooms)
        .innerJoin(games, eq(games.id, rooms.gameId))
        .leftJoin(allMembersAlias, eq(allMembersAlias.roomId, rooms.id))
        .where(and(eq(rooms.hostId, userId), condition))
        .groupBy(rooms.id, games.id)
        .orderBy(desc(rooms.createdAt)),
      this.db
        .select(selectFields)
        .from(rooms)
        .innerJoin(
          userMembershipAlias,
          and(eq(userMembershipAlias.roomId, rooms.id), eq(userMembershipAlias.userId, userId))
        )
        .innerJoin(games, eq(games.id, rooms.gameId))
        .leftJoin(allMembersAlias, eq(allMembersAlias.roomId, rooms.id))
        .where(and(ne(rooms.hostId, userId), condition))
        .groupBy(rooms.id, games.id)
        .orderBy(desc(rooms.createdAt)),
    ])

    return {
      hosted: hostedRows.map((r) => mapMyRoomRow(r as MyRoomRow)),
      joined: joinedRows.map((r) => mapMyRoomRow(r as MyRoomRow)),
    }
  }

  async findExpiredRooms(now: Date): Promise<Room[]> {
    const result = await this.db
      .select({ room: rooms, game: gameSummaryColumns, memberPreview: memberPreviewColumn })
      .from(rooms)
      .innerJoin(games, eq(games.id, rooms.gameId))
      .where(expiredRoomCondition(now))

    return result.map((row) => mapRoomRowToEntity(row.room, row.game, row.memberPreview))
  }

  async create(input: NewRoom): Promise<CreateRoomOutcome> {
    const MAX_ATTEMPTS = 5
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      try {
        return await this.db.transaction(async (tx) => {
          // Per-user limits: the user row is locked before the counts and the
          // insert, so two concurrent creations by one host cannot both read a
          // count below the limit, and a Squad Release that would make this person
          // host waits for it. This path only inserts a brand-new room row (never
          // locks an existing one), so its user-first order cannot cycle with the
          // order of `joinOpenRoom`; see `lockUserRow`.
          await lockUserRow(tx, input.hostId)

          // Read once after the lock wait: the host-limit cutoff, room and host
          // Membership all use the current instant, including on code retries.
          const now = this.clock.now()

          // Both limits, hosting first: hosting a Squad is also a Membership, so a person
          // at the Membership limit who hosts nothing is the one `join_limit_reached` is for.
          if ((await countHostedOpenRooms(tx, input.hostId, now)) >= ROOM.CREATE_LIMIT) {
            return { status: 'limit_reached' }
          }
          if ((await countActiveMemberships(tx, input.hostId, now)) >= ROOM.JOIN_LIMIT) {
            return { status: 'join_limit_reached' }
          }

          const roomRows = await tx
            .insert(rooms)
            .values({
              code: generateRoomCode(),
              name: input.name,
              hostId: input.hostId,
              gameId: input.gameId,
              maxPlayers: input.maxPlayers,
              discordLink: input.discordLink ?? null,
              discordCallId: input.discordCall.id,
              discordCallName: input.discordCall.name,
              tags: input.tags ?? [],
              language: input.language ?? 'pt-br',
              platform: input.platform ?? null,
              lastActivityAt: now,
              createdAt: now,
              updatedAt: now,
            })
            .returning()

          const roomRow = roomRows[0]
          if (!roomRow) throw new Error('Failed to create room')

          const memberRows = await tx
            .insert(roomMembers)
            .values({
              roomId: roomRow.id,
              userId: input.hostId,
              joinedAt: now,
            })
            .returning()

          const memberRow = memberRows[0]
          if (!memberRow) throw new Error('Failed to create room host membership')

          return {
            status: 'created',
            room: mapCreatedRoomRowToEntity(roomRow),
            hostMember: mapRoomMemberRowToEntity(memberRow),
          }
        })
      } catch (error) {
        if (attempt < MAX_ATTEMPTS - 1 && isUniqueConstraintViolation(error)) continue
        throw error
      }
    }
    throw new Error('Failed to generate a unique room code after 5 attempts')
  }

  async deleteExpired(id: string, now: Date): Promise<boolean> {
    // Conditional delete: a concurrent join that advanced Room Activity after
    // the scheduler listed the room keeps it alive instead of losing the row.
    const result = await this.db
      .delete(rooms)
      .where(and(eq(rooms.id, id), expiredRoomCondition(now)))
      .returning({ id: rooms.id })
    return result.length > 0
  }
}
