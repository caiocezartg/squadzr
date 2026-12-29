import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { LightMyRequestResponse } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteAccountResponseSchema, errorResponseSchema, type RoomDto } from '@squadzr/schemas'
import { SESSION_ENDED_CLOSE_CODE } from '@squadzr/schemas/ws'
import {
  account,
  auditEntries,
  catalogImportRuns,
  chatMessages,
  discordNoticeSettings,
  roomMembers,
  session,
  squadRecordMembers,
  squadRecords,
  user,
  userNotifications,
} from '@infrastructure/database/schema'
import { signIn, type TestUser } from '@test/harness/auth'
import { createLogCapture } from '@test/harness/logging'
import { connect, joinRoomChannel, subscribeCatalog } from '@test/harness/realtime'
import {
  createRoom,
  findRoomRow,
  get,
  insertGame,
  joinAll,
  memberIds,
  roomAction,
  setRoomLifecycle,
} from '@test/harness/rooms'
import { buildTestServer, type TestServer } from '@test/harness/test-server'

const NOW = new Date('2026-12-27T12:00:00.000Z')
const LATER = new Date('2026-12-27T12:30:00.000Z')
const DAY_MS = 24 * 60 * 60 * 1000

let server: TestServer
let now: Date
let ana: TestUser
let bia: TestUser
let caio: TestUser
let gameId: string
const logs = createLogCapture('error')

beforeEach(async () => {
  now = NOW
  logs.lines.length = 0
  server = await buildTestServer({}, { clock: { now: () => now }, logger: logs.logger })
  ana = await signIn(server, 'Ana', { discordId: '4242' })
  bia = await signIn(server, 'Bia')
  caio = await signIn(server, 'Caio')
  gameId = (await insertGame(server)).id
})

afterEach(async () => {
  await server.close()
})

function deleteAccount(as: TestUser | null, on = server): Promise<LightMyRequestResponse> {
  return on.app.inject({
    method: 'DELETE',
    url: `/api/users/me?expectedUserId=${as?.id ?? 'nobody'}`,
    headers: as?.headers ?? {},
  })
}

async function deleteAna(): Promise<void> {
  const response = await deleteAccount(ana)
  expect(response.statusCode, response.body).toBe(200)
}

const squadOf = (host: TestUser, maxPlayers = 5): Promise<RoomDto> =>
  createRoom(server, host, { gameId, maxPlayers })

async function readySquadOf(host: TestUser, ...others: TestUser[]): Promise<RoomDto> {
  const squad = await squadOf(host, others.length + 1)
  await joinAll(server, squad.code, others)
  return squad
}

async function sendChat(author: TestUser, squad: RoomDto): Promise<void> {
  const response = await server.app.inject({
    method: 'POST',
    url: `/api/rooms/${squad.code}/messages`,
    headers: author.headers,
    payload: { id: randomUUID(), body: 'hello' },
  })
  expect(response.statusCode, response.body).toBe(201)
}

/** How many rows of each table still point at the person. */
async function rowsOf(person: TestUser): Promise<Record<string, number>> {
  const { db } = server.app
  const [users, sessions, accounts, memberships, notifications, messages, notices, records] =
    await Promise.all([
      db.$count(user, eq(user.id, person.id)),
      db.$count(session, eq(session.userId, person.id)),
      db.$count(account, eq(account.userId, person.id)),
      db.$count(roomMembers, eq(roomMembers.userId, person.id)),
      db.$count(userNotifications, eq(userNotifications.userId, person.id)),
      db.$count(chatMessages, eq(chatMessages.authorId, person.id)),
      db.$count(discordNoticeSettings, eq(discordNoticeSettings.userId, person.id)),
      db.$count(squadRecordMembers, eq(squadRecordMembers.userId, person.id)),
    ])
  return { users, sessions, accounts, memberships, notifications, messages, notices, records }
}

const NOTHING = {
  users: 0,
  sessions: 0,
  accounts: 0,
  memberships: 0,
  notifications: 0,
  messages: 0,
  notices: 0,
  records: 0,
}

describe('DELETE /api/users/me: what is deleted and what stays', () => {
  it('removes a member and everything of theirs, and advances the Open Squad they had joined', async () => {
    await readySquadOf(ana, bia)
    const joined = await squadOf(caio)
    await joinAll(server, joined.code, [ana, bia])
    await sendChat(ana, joined)
    await sendChat(bia, joined)
    await server.app.db
      .insert(discordNoticeSettings)
      .values({ userId: ana.id, enabled: true, locale: 'en', dmChannelId: 'dm-1' })
    expect(await rowsOf(ana)).toEqual({
      users: 1,
      sessions: 1,
      accounts: 1,
      memberships: 2,
      notifications: 1,
      messages: 1,
      notices: 1,
      records: 1,
    })
    now = LATER

    await deleteAna()

    expect(await rowsOf(ana)).toEqual(NOTHING)
    expect(await memberIds(server, joined)).toEqual([bia.id, caio.id].sort())
    expect(await findRoomRow(server, joined.id)).toMatchObject({
      hostId: caio.id,
      readyAt: null,
      lastActivityAt: LATER,
      updatedAt: LATER,
    })
    expect((await rowsOf(bia)).messages).toBe(1)
  })

  it('leaves a Ready Squad they had joined as it was, with one member fewer and no free seat', async () => {
    const ready = await readySquadOf(bia, ana, caio)
    const before = await findRoomRow(server, ready.id)
    expect(before!.readyAt).toEqual(NOW)
    now = LATER

    await deleteAna()

    expect(await findRoomRow(server, ready.id)).toEqual(before)
    expect(await memberIds(server, ready)).toEqual([bia.id, caio.id].sort())
    const newcomer = await signIn(server, 'Duda')
    const join = await roomAction(server, newcomer, ready.code, 'join')
    expect(join.statusCode).toBe(422)
    expect(errorResponseSchema.parse(join.json()).error).toBe('ROOM_READY')
  })

  it('deletes the Open Squad they host', async () => {
    const hosted = await squadOf(ana)
    await joinAll(server, hosted.code, [bia])

    await deleteAna()

    expect(await findRoomRow(server, hosted.id)).toBeNull()
    expect((await rowsOf(bia)).memberships).toBe(0)
    expect((await rowsOf(bia)).notifications).toBe(0)
  })

  it('deletes the Ready Squad they host and keeps the record and notifications of the others', async () => {
    const hosted = await readySquadOf(ana, bia)

    await deleteAna()

    expect(await findRoomRow(server, hosted.id)).toBeNull()
    const [record] = await server.app.db
      .select()
      .from(squadRecords)
      .where(eq(squadRecords.roomId, hosted.id))
    expect(record).toMatchObject({ hostId: null })
    expect(await rowsOf(bia)).toMatchObject({ records: 1, notifications: 1 })
    const [notification] = await server.app.db
      .select()
      .from(userNotifications)
      .where(eq(userNotifications.userId, bia.id))
    expect(JSON.stringify(notification!.payload)).toContain(ana.name)
  })

  it('does not reopen an expired Open Squad they had joined', async () => {
    const expired = await squadOf(bia)
    await joinAll(server, expired.code, [ana])
    const lastActivityAt = new Date(NOW.getTime() - DAY_MS)
    await setRoomLifecycle(server, expired.id, {
      createdAt: lastActivityAt,
      lastActivityAt,
      readyAt: null,
    })

    await deleteAna()

    expect(await findRoomRow(server, expired.id)).toMatchObject({ lastActivityAt })
  })

  it('keeps the Audit Entries and import runs of an admin, with the recorded name', async () => {
    const admin = await signIn(server, 'Admin Rui', { role: 'admin' })
    const squad = await squadOf(bia)
    const close = await server.app.inject({
      method: 'POST',
      url: `/api/admin/squads/${squad.id}/close`,
      headers: admin.headers,
      payload: { reason: 'Offensive name' },
    })
    expect(close.statusCode, close.body).toBe(204)
    await server.app.db.insert(catalogImportRuns).values({
      trigger: 'manual',
      requestedById: admin.id,
      requestedByName: admin.name,
      status: 'requested',
      requestedAt: NOW,
    })

    const response = await deleteAccount(admin)

    expect(response.statusCode, response.body).toBe(200)
    expect(await server.app.db.select().from(auditEntries)).toEqual([
      expect.objectContaining({ actorId: null, actorName: 'Admin Rui', reason: 'Offensive name' }),
    ])
    expect(await server.app.db.select().from(catalogImportRuns)).toEqual([
      expect.objectContaining({ requestedById: null, requestedByName: 'Admin Rui' }),
    ])
  })

  it('refuses the Owner, by the stored role, and changes nothing', async () => {
    const hosted = await squadOf(ana)
    await server.app.db.update(user).set({ role: 'owner' }).where(eq(user.id, ana.id))
    const tab = await connect(server, ana)

    const response = await deleteAccount(ana)

    expect(response.statusCode).toBe(422)
    expect(errorResponseSchema.parse(response.json()).error).toBe('OWNER_CANNOT_DELETE_ACCOUNT')
    expect(response.headers['set-cookie']).toBeUndefined()
    expect(await rowsOf(ana)).toMatchObject({ users: 1, sessions: 1, memberships: 1 })
    expect(await findRoomRow(server, hosted.id)).not.toBeNull()
    expect(await tab.drain()).toEqual([])
    tab.client.close()
  })
})

describe('DELETE /api/users/me: the answer', () => {
  it('refuses a request without a session', async () => {
    const response = await deleteAccount(null)

    expect(response.statusCode).toBe(401)
    expect(errorResponseSchema.parse(response.json()).error).toBe('UNAUTHORIZED')
  })

  it('deletes only the user of the session, whatever the request names', async () => {
    const response = await server.app.inject({
      method: 'DELETE',
      url: `/api/users/me?expectedUserId=${ana.id}&id=${bia.id}`,
      headers: ana.headers,
      payload: { id: bia.id, userId: bia.id },
    })

    expect(response.statusCode).toBe(200)
    expect(deleteAccountResponseSchema.parse(response.json())).toEqual({ success: true })
    expect((await rowsOf(ana)).users).toBe(0)
    expect((await rowsOf(bia)).users).toBe(1)
  })

  it('deletes nobody when the session is not of the account that was confirmed', async () => {
    const response = await server.app.inject({
      method: 'DELETE',
      url: `/api/users/me?expectedUserId=${ana.id}`,
      headers: bia.headers,
    })

    expect(response.statusCode).toBe(409)
    expect(errorResponseSchema.parse(response.json()).error).toBe('ACCOUNT_CHANGED')
    expect(response.headers['set-cookie']).toBeUndefined()
    expect(await rowsOf(ana)).toMatchObject({ users: 1, sessions: 1 })
    expect(await rowsOf(bia)).toMatchObject({ users: 1, sessions: 1 })
  })

  it('refuses a request that does not name the account', async () => {
    const response = await server.app.inject({
      method: 'DELETE',
      url: '/api/users/me',
      headers: ana.headers,
    })

    expect(response.statusCode).toBe(400)
    expect((await rowsOf(ana)).users).toBe(1)
  })

  it('refuses the old session afterwards', async () => {
    await deleteAna()

    expect((await get(server, '/api/users/me', ana)).statusCode).toBe(401)
    expect((await deleteAccount(ana)).statusCode).toBe(401)
  })

  it('clears the session cookie as a sign-out does, on the shared domain', async () => {
    const production = await buildTestServer({
      NODE_ENV: 'production',
      BETTER_AUTH_COOKIE_DOMAIN: 'squadzr.app',
    })
    try {
      const [leaver, signedOut] = await Promise.all([
        signIn(production, 'Leaver'),
        signIn(production, 'Signed out'),
      ])
      const signOut = await production.app.inject({
        method: 'POST',
        url: '/api/auth/sign-out',
        headers: { ...signedOut.headers, origin: 'http://localhost:5173' },
        payload: {},
      })
      expect(signOut.statusCode, signOut.body).toBe(200)

      const deletion = await production.app.inject({
        method: 'DELETE',
        url: `/api/users/me?expectedUserId=${leaver.id}`,
        headers: { ...leaver.headers, origin: 'http://localhost:5173' },
      })

      expect(deletion.statusCode, deletion.body).toBe(200)
      const cookies = [deletion.headers['set-cookie']].flat()
      expect(cookies).toEqual([signOut.headers['set-cookie']].flat())
      expect(cookies).toContainEqual(
        expect.stringMatching(
          /^better-auth\.session_token=; Max-Age=0; Domain=squadzr\.app; Path=\/; HttpOnly; Secure; SameSite=Lax$/
        )
      )
    } finally {
      await production.close()
    }
  })
})

describe('DELETE /api/users/me: what the others hear', () => {
  it('broadcasts a deletion for each hosted Squad and an update for each other one', async () => {
    const ready = await readySquadOf(ana, bia)
    const joined = await squadOf(caio)
    await joinAll(server, joined.code, [ana])
    const [biaTab, caioTab, board] = [
      await connect(server, bia),
      await connect(server, caio),
      await connect(server),
    ]
    await joinRoomChannel(biaTab, ready.code)
    await joinRoomChannel(caioTab, joined.code)
    await subscribeCatalog(board)

    await deleteAna()

    expect(await biaTab.drain()).toEqual([
      expect.objectContaining({
        type: 'room_deleted',
        payload: { roomId: ready.id, roomCode: ready.code },
      }),
    ])
    const [snapshot] = await caioTab.drain()
    expect(snapshot).toMatchObject({
      type: 'room_snapshot',
      payload: { players: [{ id: caio.id }] },
    })
    expect(await board.drain()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'room_removed',
          payload: { roomId: ready.id, roomCode: ready.code },
        }),
        expect.objectContaining({
          type: 'room_updated',
          payload: { roomId: joined.id, roomCode: joined.code, memberCount: 1 },
        }),
      ])
    )
    for (const tab of [biaTab, caioTab, board]) tab.client.close()
  })

  it('closes every socket of the person, and nobody else, as an ended session', async () => {
    const [tab, phone, biaTab] = [
      await connect(server, ana),
      await connect(server, ana),
      await connect(server, bia),
    ]

    await deleteAna()

    const ended = { code: SESSION_ENDED_CLOSE_CODE, reason: 'Session ended' }
    expect(await tab.clientClosed).toEqual(ended)
    expect(await phone.clientClosed).toEqual(ended)
    expect(await biaTab.drain()).toEqual([])
    biaTab.client.close()
  })

  it('logs a broadcast or a socket close that fails and still deletes, answers and goes on', async () => {
    const hosted = await squadOf(ana)
    const joined = await squadOf(bia)
    await joinAll(server, joined.code, [ana])
    vi.spyOn(server.app.broadcaster, 'broadcastRoomDeleted').mockImplementation(() => {
      throw new Error('broadcast failed')
    })
    const updated = vi.spyOn(server.app.broadcaster, 'broadcastRoomUpdated')
    vi.spyOn(server.app.realtime.connections, 'closeAll').mockImplementation(() => {
      throw new Error('close failed')
    })

    const response = await deleteAccount(ana)

    expect(response.statusCode, response.body).toBe(200)
    expect(response.headers['set-cookie']).toBeDefined()
    expect((await rowsOf(ana)).users).toBe(0)
    expect(await findRoomRow(server, hosted.id)).toBeNull()
    expect(updated).toHaveBeenCalledWith(joined.id, joined.code)
    await vi.waitFor(() => {
      const failures = logs.lines.map((line) => JSON.parse(line) as { step?: string; msg: string })
      expect(failures).toEqual([
        expect.objectContaining({ step: 'broadcast', msg: 'Account deletion follow-up failed' }),
        expect.objectContaining({ step: 'sockets', msg: 'Account deletion follow-up failed' }),
      ])
    })
  })
})
