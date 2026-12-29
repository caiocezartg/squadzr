import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { LightMyRequestResponse } from 'fastify'
import pg from 'pg'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorResponseSchema, type RoomDto } from '@squadzr/schemas'
import type { DiscordNoticeOutcome } from '@domain/services/discord-notice-sender.interface'
import {
  auditEntries,
  chatMessages,
  discordNoticeSettings,
  roomMembers,
  squadRecordMembers,
  squadRecords,
  user,
  userNotifications,
} from '@infrastructure/database/schema'
import { signIn, type TestUser } from '@test/harness/auth'
import {
  pauseTransactions,
  waitForLockedSessions,
  withinDeadline,
  type TransactionPause,
} from '@test/harness/locks'
import { createLogCapture } from '@test/harness/logging'
import {
  createRoom,
  findRoomRow,
  insertGame,
  joinAll,
  memberIds,
  postRoom,
  roomAction,
} from '@test/harness/rooms'
import { buildTestServer, DISCORD_NOTICES_ENV, type TestServer } from '@test/harness/test-server'
import { createMockDiscordNoticeSender } from '@test/mocks'

// #263: account deletion racing whatever else changes the person's Squads. One operation is parked
// inside its transaction, holding its locks, until the other is parked on those locks.

type Operation = () => Promise<LightMyRequestResponse>

let server: TestServer
let control: pg.Client
let sender: ReturnType<typeof createMockDiscordNoticeSender>
let ana: TestUser
let bia: TestUser
let caio: TestUser
let gameId: string
const logs = createLogCapture('error')

beforeEach(async () => {
  logs.lines.length = 0
  sender = createMockDiscordNoticeSender()
  server = await buildTestServer(DISCORD_NOTICES_ENV, {
    discordNoticeSender: sender,
    logger: logs.logger,
  })
  control = new pg.Client({ connectionString: server.databaseUrl })
  await control.connect()
  ana = await signIn(server, 'Ana', { discordId: '4242' })
  bia = await signIn(server, 'Bia')
  caio = await signIn(server, 'Caio')
  gameId = (await insertGame(server)).id
})

afterEach(async () => {
  await control.end()
  await server.close()
})

const squadOf = (host: TestUser, maxPlayers = 5): Promise<RoomDto> =>
  createRoom(server, host, { gameId, maxPlayers })

const deletionOf =
  (person: TestUser): Operation =>
  async () =>
    server.app.inject({
      method: 'DELETE',
      url: `/api/users/me?expectedUserId=${person.id}`,
      headers: person.headers,
    })

const joinBy =
  (person: TestUser, squad: RoomDto): Operation =>
  () =>
    roomAction(server, person, squad.code, 'join')

const leaveBy =
  (person: TestUser, squad: RoomDto): Operation =>
  () =>
    roomAction(server, person, squad.code, 'leave')

const chatBy =
  (person: TestUser, squad: RoomDto): Operation =>
  async () =>
    server.app.inject({
      method: 'POST',
      url: `/api/rooms/${squad.code}/messages`,
      headers: person.headers,
      payload: { id: randomUUID(), body: 'hello' },
    })

const closureBy =
  (admin: TestUser, squad: RoomDto): Operation =>
  async () =>
    server.app.inject({
      method: 'POST',
      url: `/api/admin/squads/${squad.id}/close`,
      headers: admin.headers,
      payload: { reason: 'Offensive name' },
    })

/** The deletion parks here with every lock it takes: the rooms and the user row. */
const pauseDeletionOf = (person: TestUser): Promise<TransactionPause> =>
  pauseTransactions(control, 'BEFORE DELETE ON "user"', `OLD.id = '${person.id}'`)

const pauseFillingOf = (squad: RoomDto): Promise<TransactionPause> =>
  pauseTransactions(
    control,
    'BEFORE UPDATE ON rooms',
    `OLD.id = '${squad.id}' AND OLD.ready_at IS NULL AND NEW.ready_at IS NOT NULL`
  )

/** Runs `second` against the locks `first` holds at the pause, then lets both finish. */
async function overlap(pause: TransactionPause, first: Operation, second: Operation) {
  const firstResponse = first()
  await pause.reached()
  const secondResponse = second()
  await waitForLockedSessions(control, 2, ['%'])
  await pause.release()
  return withinDeadline(Promise.all([firstResponse, secondResponse]), 'The overlapping operations')
}

function expectOk(...responses: LightMyRequestResponse[]): void {
  for (const response of responses) {
    expect(response.statusCode, response.body).toBeLessThan(300)
  }
}

function expectRefusal(response: LightMyRequestResponse, status: number, code: string): void {
  expect(response.statusCode, response.body).toBe(status)
  expect(errorResponseSchema.parse(response.json()).error).toBe(code)
}

/** The account is gone, and with it every row that would point at it. */
async function expectGone(person: TestUser): Promise<void> {
  const { db } = server.app
  expect(await db.$count(user, eq(user.id, person.id))).toBe(0)
  expect(await db.$count(roomMembers, eq(roomMembers.userId, person.id))).toBe(0)
  expect(await db.$count(chatMessages, eq(chatMessages.authorId, person.id))).toBe(0)
}

function broadcasts() {
  return {
    updated: vi.spyOn(server.app.broadcaster, 'broadcastRoomUpdated'),
    deleted: vi.spyOn(server.app.broadcaster, 'broadcastRoomDeleted'),
  }
}

describe('a deletion and a join or creation by the same person', () => {
  it('starts over when a join commits after it read the Squads', async () => {
    const [first, second] = [await squadOf(bia), await squadOf(caio)]
    await joinAll(server, first.code, [ana])
    const pause = await pauseTransactions(
      control,
      'AFTER INSERT ON room_members',
      `NEW.user_id = '${ana.id}'`
    )
    const { updated } = broadcasts()

    const responses = await overlap(pause, joinBy(ana, second), deletionOf(ana))

    expectOk(...responses)
    await expectGone(ana)
    expect(await memberIds(server, second)).toEqual([caio.id])
    // The join's own broadcast, then the deletion's for each Squad.
    expect(updated.mock.calls.map(([roomId]) => roomId).sort()).toEqual(
      [second.id, first.id, second.id].sort()
    )
  })

  it('starts over when a creation commits after it read the Squads', async () => {
    const pause = await pauseTransactions(
      control,
      'AFTER INSERT ON room_members',
      `NEW.user_id = '${ana.id}'`
    )
    const { deleted } = broadcasts()

    const [creation, deletion] = await overlap(
      pause,
      () => postRoom(server, ana, { gameId }),
      deletionOf(ana)
    )

    expectOk(creation!, deletion!)
    await expectGone(ana)
    const created = creation!.json<{ room: RoomDto }>().room
    expect(await findRoomRow(server, created.id)).toBeNull()
    expect(deleted.mock.calls).toEqual([[created.id, created.code]])
  })

  it('answers USER_NOT_FOUND to a join that waited for it', async () => {
    const squad = await squadOf(bia)
    const before = await findRoomRow(server, squad.id)

    const [deletion, join] = await overlap(
      await pauseDeletionOf(ana),
      deletionOf(ana),
      joinBy(ana, squad)
    )

    expectOk(deletion!)
    expectRefusal(join!, 404, 'USER_NOT_FOUND')
    expect(await findRoomRow(server, squad.id)).toEqual(before)
    expect(await memberIds(server, squad)).toEqual([bia.id])
  })

  it('answers USER_NOT_FOUND to a creation that waited for it', async () => {
    const [deletion, creation] = await overlap(await pauseDeletionOf(ana), deletionOf(ana), () =>
      postRoom(server, ana, { gameId })
    )

    expectOk(deletion!)
    expectRefusal(creation!, 404, 'USER_NOT_FOUND')
    await expectGone(ana)
  })
})

describe('a deletion and the join that fills a Squad of the person', () => {
  it('frees the seat first: the join finds an Open Squad', async () => {
    const squad = await squadOf(bia, 3)
    await joinAll(server, squad.code, [ana])

    const responses = await overlap(
      await pauseDeletionOf(ana),
      deletionOf(ana),
      joinBy(caio, squad)
    )

    expectOk(...responses)
    expect(await memberIds(server, squad)).toEqual([bia.id, caio.id].sort())
    expect((await findRoomRow(server, squad.id))!.readyAt).toBeNull()
  })

  it('comes after the join: the Squad stays Ready and its record loses only their line', async () => {
    const squad = await squadOf(bia, 3)
    await joinAll(server, squad.code, [ana])

    const responses = await overlap(
      await pauseFillingOf(squad),
      joinBy(caio, squad),
      deletionOf(ana)
    )

    expectOk(...responses)
    await expectGone(ana)
    expect(await memberIds(server, squad)).toEqual([bia.id, caio.id].sort())
    const row = await findRoomRow(server, squad.id)
    expect(row!.readyAt).not.toBeNull()
    expect(row!.lastActivityAt).toEqual(row!.readyAt)
    const recorded = await server.app.db
      .select({ userId: squadRecordMembers.userId })
      .from(squadRecordMembers)
      .innerJoin(squadRecords, eq(squadRecords.id, squadRecordMembers.recordId))
      .where(eq(squadRecords.roomId, squad.id))
    expect(recorded.map((line) => line.userId).sort()).toEqual([bia.id, caio.id].sort())
  })

  it('deletes the Squad they host first: the join finds none', async () => {
    const squad = await squadOf(ana, 2)

    const [deletion, join] = await overlap(
      await pauseDeletionOf(ana),
      deletionOf(ana),
      joinBy(bia, squad)
    )

    expectOk(deletion!)
    expectRefusal(join!, 404, 'ROOM_NOT_FOUND')
    expect(await findRoomRow(server, squad.id)).toBeNull()
  })

  it('finishes both when they lock the same two Squads in opposite orders', async () => {
    const squads = [await squadOf(bia, 3), await squadOf(caio, 3)]
    for (const squad of squads) await joinAll(server, squad.code, [ana])
    // The deletion locks in ascending id. The join holds the last Squad and then, in its Squad
    // Release, asks for the first, so only a deadlock gets them out.
    const [first, last] = squads.sort((a, b) => (a.id < b.id ? -1 : 1))
    const duda = await signIn(server, 'Duda')

    const responses = await overlap(
      await pauseFillingOf(last!),
      joinBy(duda, last!),
      deletionOf(ana)
    )

    expectOk(...responses)
    await expectGone(ana)
    expect(await memberIds(server, first!)).toEqual([first!.hostId])
    expect(await memberIds(server, last!)).toEqual([last!.hostId, duda.id].sort())
    await vi.waitFor(
      async () => {
        const { rows } = await control.query<{ deadlocks: number }>(
          'SELECT deadlocks::int FROM pg_stat_database WHERE datname = current_database()'
        )
        expect(rows[0]!.deadlocks).toBeGreaterThan(0)
      },
      { timeout: 5_000 }
    )
  })
})

describe('a deletion and a leave by the same person', () => {
  it('comes after the leave', async () => {
    const squad = await squadOf(bia)
    await joinAll(server, squad.code, [ana])
    const pause = await pauseTransactions(
      control,
      'BEFORE DELETE ON room_members',
      `OLD.user_id = '${ana.id}'`
    )

    const responses = await overlap(pause, leaveBy(ana, squad), deletionOf(ana))

    expectOk(...responses)
    await expectGone(ana)
    expect(await memberIds(server, squad)).toEqual([bia.id])
  })

  it('waits for the Squad before it takes the user row, so it cannot block who holds the Squad', async () => {
    const squad = await squadOf(bia)
    await joinAll(server, squad.code, [ana])
    const pause = await pauseTransactions(
      control,
      'BEFORE DELETE ON room_members',
      `OLD.user_id = '${ana.id}'`
    )
    const leave = leaveBy(ana, squad)()
    await pause.reached()
    const deletion = deletionOf(ana)()
    await waitForLockedSessions(control, 2, ['%'])

    // Fails at once when the deletion already holds the row.
    await control.query('SELECT id FROM "user" WHERE id = $1 FOR UPDATE NOWAIT', [ana.id])

    await pause.release()
    expectOk(
      ...(await withinDeadline(Promise.all([leave, deletion]), 'The leave and the deletion'))
    )
    await expectGone(ana)
  })

  it('comes before the leave, which finds no Membership', async () => {
    const squad = await squadOf(bia)
    await joinAll(server, squad.code, [ana])

    const [deletion, leave] = await overlap(
      await pauseDeletionOf(ana),
      deletionOf(ana),
      leaveBy(ana, squad)
    )

    expectOk(deletion!)
    expectRefusal(leave!, 422, 'NOT_ROOM_MEMBER')
    expect(await memberIds(server, squad)).toEqual([bia.id])
  })
})

describe('a deletion and a chat send by the same person', () => {
  it('comes after the send and deletes the message', async () => {
    const squad = await squadOf(bia)
    await joinAll(server, squad.code, [ana])
    const pause = await pauseTransactions(
      control,
      'AFTER INSERT ON chat_messages',
      `NEW.author_id = '${ana.id}'`
    )

    const responses = await overlap(pause, chatBy(ana, squad), deletionOf(ana))

    expectOk(...responses)
    await expectGone(ana)
  })

  it('comes before the send, which finds no Membership', async () => {
    const squad = await squadOf(bia)
    await joinAll(server, squad.code, [ana])

    const [deletion, send] = await overlap(
      await pauseDeletionOf(ana),
      deletionOf(ana),
      chatBy(ana, squad)
    )

    expectOk(deletion!)
    expectRefusal(send!, 422, 'NOT_ROOM_MEMBER')
    await expectGone(ana)
  })
})

describe('a deletion and an Admin Closure', () => {
  let admin: TestUser
  let squad: RoomDto

  beforeEach(async () => {
    admin = await signIn(server, 'Admin Rui', { role: 'admin' })
    squad = await squadOf(bia)
    await joinAll(server, squad.code, [ana])
  })

  it('comes after the closure of a Squad the person was in', async () => {
    const pause = await pauseTransactions(
      control,
      'BEFORE DELETE ON rooms',
      `OLD.id = '${squad.id}'`
    )
    const { updated } = broadcasts()

    const responses = await overlap(pause, closureBy(admin, squad), deletionOf(ana))

    expectOk(...responses)
    await expectGone(ana)
    expect(await findRoomRow(server, squad.id)).toBeNull()
    expect(updated).not.toHaveBeenCalled()
  })

  it('comes before the closure, which tells only who is left', async () => {
    const responses = await overlap(
      await pauseDeletionOf(ana),
      deletionOf(ana),
      closureBy(admin, squad)
    )

    expectOk(...responses)
    expect(await findRoomRow(server, squad.id)).toBeNull()
    const told = await server.app.db.select().from(userNotifications)
    expect(told.map((notification) => notification.userId)).toEqual([bia.id])
  })

  it('refuses a closure by the person being deleted, even with their messages in that Squad', async () => {
    await joinAll(server, squad.code, [admin])
    expectOk(await chatBy(admin, squad)(), await leaveBy(admin, squad)())

    const [deletion, closure] = await overlap(
      await pauseDeletionOf(admin),
      deletionOf(admin),
      closureBy(admin, squad)
    )

    expectOk(deletion!)
    expectRefusal(closure!, 404, 'USER_NOT_FOUND')
    expect(await memberIds(server, squad)).toEqual([ana.id, bia.id].sort())
    expect(await server.app.db.$count(auditEntries)).toBe(0)
  })
})

describe('a deletion and Discord Notices', () => {
  it('stores nothing for an activation that waited for it', async () => {
    const [deletion, activation] = await overlap(
      await pauseDeletionOf(ana),
      deletionOf(ana),
      async () =>
        server.app.inject({
          method: 'POST',
          url: '/api/discord-notices',
          headers: ana.headers,
          payload: { locale: 'en' },
        })
    )

    expectOk(deletion!)
    expectRefusal(activation!, 404, 'USER_NOT_FOUND')
    expect(await server.app.db.$count(discordNoticeSettings)).toBe(0)
  })

  it('lets a notice in progress finish, and be refused, without a trace', async () => {
    await server.app.db
      .insert(discordNoticeSettings)
      .values({ userId: ana.id, enabled: true, locale: 'en', dmChannelId: 'dm-1' })
    const delivery = Promise.withResolvers<DiscordNoticeOutcome>()
    sender.send.mockReturnValue(delivery.promise)
    const admin = await signIn(server, 'Admin Rui', { role: 'admin' })
    const squad = await squadOf(bia)
    await joinAll(server, squad.code, [ana])
    expectOk(await closureBy(admin, squad)())
    await vi.waitFor(() => expect(sender.send).toHaveBeenCalledOnce())

    expectOk(await deletionOf(ana)())
    delivery.resolve({ kind: 'refused', code: 50278 })
    // Closing waits for the notice, so whatever it logs is in.
    await server.app.close()

    expect(logs.lines).toEqual([])
  })
})

describe('restarts', () => {
  /** Aborts the first `failures` attempts as a deadlock would; the sequence survives the rollbacks. */
  async function failAttempts(failures: number): Promise<void> {
    await control.query(`
      CREATE SEQUENCE deletion_attempts;
      CREATE FUNCTION fail_deletion() RETURNS trigger AS $$
      BEGIN
        IF nextval('deletion_attempts') <= ${failures} THEN
          RAISE EXCEPTION 'deadlock detected' USING ERRCODE = '40P01';
        END IF;
        RETURN OLD;
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER fail_deletion BEFORE DELETE ON "user"
      FOR EACH ROW EXECUTE FUNCTION fail_deletion();
    `)
  }

  async function attempts(): Promise<number> {
    const { rows } = await control.query<{ total: number }>(
      'SELECT last_value::int AS total FROM deletion_attempts'
    )
    return rows[0]!.total
  }

  it('succeeds on the third attempt', async () => {
    const squad = await squadOf(ana)
    await failAttempts(2)

    expectOk(await deletionOf(ana)())

    expect(await attempts()).toBe(3)
    await expectGone(ana)
    expect(await findRoomRow(server, squad.id)).toBeNull()
  })

  it('stops after three attempts and changes nothing', async () => {
    const squad = await squadOf(ana)
    await failAttempts(3)

    expectRefusal(await deletionOf(ana)(), 500, 'INTERNAL_ERROR')

    expect(await attempts()).toBe(3)
    expect(await memberIds(server, squad)).toEqual([ana.id])
  })

  it('deletes once when the person asks twice at the same time', async () => {
    const squad = await squadOf(ana)

    const [first, second] = await overlap(
      await pauseDeletionOf(ana),
      deletionOf(ana),
      deletionOf(ana)
    )

    expectOk(first!)
    expectRefusal(second!, 404, 'USER_NOT_FOUND')
    expect(await findRoomRow(server, squad.id)).toBeNull()
  })
})
