import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import type { Locale } from '@squadzr/schemas'
import type { DiscordNoticeOutcome } from '@domain/services/discord-notice-sender.interface'
import { discordNoticeSettings, userNotifications } from '@infrastructure/database/schema'
import { signIn, type TestUser } from '@test/harness/auth'
import { createLogCapture, type LogCapture } from '@test/harness/logging'
import { connect } from '@test/harness/realtime'
import { DISCORD_INVITE, createRoom, insertGame, joinAll } from '@test/harness/rooms'
import { DISCORD_NOTICES_ENV, buildTestServer, type TestServer } from '@test/harness/test-server'
import { createMockDiscordNoticeSender } from '@test/mocks'

let server: TestServer
let sender: ReturnType<typeof createMockDiscordNoticeSender>
let logs: LogCapture
let gameId: string
let coverUrl: string
let closed: boolean

beforeEach(async () => {
  sender = createMockDiscordNoticeSender()
  logs = createLogCapture()
  closed = false
  server = await buildTestServer(DISCORD_NOTICES_ENV, {
    discordNoticeSender: sender,
    logger: logs.logger,
  })
  ;({ id: gameId, coverUrl } = await insertGame(server, { name: 'VALORANT' }))
})

afterEach(async () => {
  if (!closed) await server.close()
})

/** Signs in a person whose notices are on, in a channel named after them. */
async function optedIn(name: string, locale: Locale = 'en'): Promise<TestUser> {
  const person = await signIn(server, name)
  await server.app.db
    .insert(discordNoticeSettings)
    .values({ userId: person.id, enabled: true, locale, dmChannelId: `dm-${name}` })
  return person
}

async function settingsOf(person: TestUser) {
  const [row] = await server.app.db
    .select()
    .from(discordNoticeSettings)
    .where(eq(discordNoticeSettings.userId, person.id))
  return row
}

/** Every notice sent so far, by the name of the person it went to. */
function sent(): Record<string, { type: string; locale: string; notice: object }[]> {
  const byPerson: ReturnType<typeof sent> = {}
  for (const [recipient, notice, locale] of sender.send.mock.calls) {
    const name = 'dmChannelId' in recipient ? recipient.dmChannelId.slice('dm-'.length) : '?'
    ;(byPerson[name] ??= []).push({ type: notice.type, locale, notice })
  }
  return byPerson
}

const sentTo = (count: number) => vi.waitFor(() => expect(sender.send).toHaveBeenCalledTimes(count))

describe('Discord Notices of a completed Squad', () => {
  it('tell each member with notices on, in their language, with the invite', async () => {
    const host = await optedIn('Host', 'pt-BR')
    const quiet = await signIn(server, 'Quiet')
    const last = await optedIn('Last')
    const room = await createRoom(server, host, { gameId, name: 'Ranked', maxPlayers: 3 })
    await joinAll(server, room.code, [quiet])
    expect(sender.send).not.toHaveBeenCalled()

    await joinAll(server, room.code, [last])
    await sentTo(2)

    const notice = {
      type: 'room_ready',
      squadName: 'Ranked',
      gameName: 'VALORANT',
      squadCode: room.code,
      preview: { gameId, filled: 3, total: 3, language: room.language },
      discordLink: DISCORD_INVITE,
    }
    expect(sent()).toEqual({
      Host: [{ type: 'room_ready', locale: 'pt-BR', notice }],
      Last: [{ type: 'room_ready', locale: 'en', notice }],
    })
  })

  it('go out even to a person with an open socket', async () => {
    const host = await optedIn('Host')
    const room = await createRoom(server, host, { gameId, maxPlayers: 2 })
    const socket = await connect(server, host)

    await joinAll(server, room.code, [await signIn(server, 'Last')])
    await sentTo(1)

    expect((await socket.drain()).map((message) => message.type)).toContain('notification')
    expect(Object.keys(sent())).toEqual(['Host'])
    socket.client.terminate()
  })

  it('tell the new owner and the members of a closed Squad, and keep member_left in the bell', async () => {
    const owner = await signIn(server, 'Owner')
    const heir = await optedIn('Heir')
    const stranded = await optedIn('Stranded')
    const host = await signIn(server, 'Host')
    const target = await createRoom(server, host, { gameId, name: 'Target', maxPlayers: 3 })
    const inherited = await createRoom(server, owner, { gameId, name: 'Inherited', maxPlayers: 5 })
    await joinAll(server, inherited.code, [heir])
    const leaver = await signIn(server, 'Leaver')
    await joinAll(server, inherited.code, [leaver])
    // Whoever hosts another Squad cannot inherit this one, so it closes when its owner leaves.
    const orphan = await createRoom(server, leaver, { gameId, name: 'Orphan', maxPlayers: 5 })
    await createRoom(server, stranded, { gameId, name: 'Own', maxPlayers: 5 })
    await joinAll(server, orphan.code, [stranded])

    await joinAll(server, target.code, [owner])
    await joinAll(server, target.code, [leaver])
    await sentTo(2)

    expect(sent()).toEqual({
      Heir: [
        {
          type: 'host_transferred',
          locale: 'en',
          notice: {
            type: 'host_transferred',
            squadName: 'Inherited',
            gameName: 'VALORANT',
            squadCode: inherited.code,
            // The owner and the other member left when Target filled: only the heir is still in.
            preview: { gameId, filled: 1, total: 5, language: inherited.language },
          },
        },
      ],
      Stranded: [
        {
          type: 'room_closed',
          locale: 'en',
          notice: {
            type: 'room_closed',
            squadName: 'Orphan',
            gameName: 'VALORANT',
            gameCoverUrl: coverUrl,
          },
        },
      ],
    })
    // The bell did get the `member_left` that Discord did not.
    const bell = await server.app.db
      .select({ type: userNotifications.type })
      .from(userNotifications)
      .where(eq(userNotifications.userId, heir.id))
    expect(bell.map(({ type }) => type).sort()).toEqual(['host_transferred', 'member_left'])
  })
})

describe('Discord Notices of an Admin Closure', () => {
  it('quote the reason to each member with notices on, without the invite', async () => {
    const moderator = await signIn(server, 'Mo Moderator', { role: 'moderator' })
    const host = await optedIn('Host')
    const member = await optedIn('Member', 'pt-BR')
    const room = await createRoom(server, host, { gameId, name: 'Ranked', maxPlayers: 5 })
    await joinAll(server, room.code, [member])

    const response = await server.app.inject({
      method: 'POST',
      url: `/api/admin/squads/${room.id}/close`,
      headers: moderator.headers,
      payload: { reason: 'Offensive squad name' },
    })
    expect(response.statusCode, response.body).toBe(204)
    await sentTo(2)

    const notice = {
      type: 'room_closed_by_admin',
      squadName: 'Ranked',
      gameName: 'VALORANT',
      gameCoverUrl: coverUrl,
      reason: 'Offensive squad name',
    }
    expect(sent()).toEqual({
      Host: [{ type: 'room_closed_by_admin', locale: 'en', notice }],
      Member: [{ type: 'room_closed_by_admin', locale: 'pt-BR', notice }],
    })
  })
})

describe('a delivery that goes wrong', () => {
  /** A Squad of two opted-in people that has just completed; the join has already been answered. */
  async function complete(): Promise<{ host: TestUser; last: TestUser }> {
    const host = await optedIn('Host')
    const last = await optedIn('Last')
    const room = await createRoom(server, host, { gameId, name: 'Ranked', maxPlayers: 2 })
    await joinAll(server, room.code, [last])
    return { host, last }
  }

  /** Discord answers `outcome` to the host and delivers to anyone else. */
  function answerHost(outcome: DiscordNoticeOutcome | Promise<DiscordNoticeOutcome>): void {
    sender.send.mockImplementation(async (recipient) =>
      'dmChannelId' in recipient && recipient.dmChannelId === 'dm-Host'
        ? outcome
        : { kind: 'delivered', dmChannelId: 'dm-Last' }
    )
  }

  it('turns notices off for the refused person alone', async () => {
    answerHost({ kind: 'refused', code: 50007 })

    const { host, last } = await complete()

    await vi.waitFor(async () =>
      expect(await settingsOf(host)).toMatchObject({ enabled: false, disabledReason: 'refused' })
    )
    expect((await settingsOf(host))?.disabledAt).toBeInstanceOf(Date)
    expect(await settingsOf(last)).toMatchObject({ enabled: true })
    const status = await server.app.inject({
      method: 'GET',
      url: '/api/discord-notices',
      headers: host.headers,
    })
    expect(status.json()).toMatchObject({ enabled: false, disabledReason: 'refused' })
  })

  it('leaves notices on after an outage, and never fails the join', async () => {
    sender.send.mockRejectedValue(new Error(`failed to send ${DISCORD_INVITE}`))

    const { host, last } = await complete()
    await sentTo(2)
    await vi.waitFor(() =>
      expect(
        logs.lines.filter((line) => line.includes('Discord notice sender failed'))
      ).toHaveLength(2)
    )

    expect(await settingsOf(host)).toMatchObject({ enabled: true })
    expect(await settingsOf(last)).toMatchObject({ enabled: true })
    expect(logs.lines.join('\n')).not.toContain(DISCORD_INVITE)
  })

  it('does not hold the response, and is waited for by a closing server', async () => {
    const answer = Promise.withResolvers<DiscordNoticeOutcome>()
    answerHost(answer.promise)

    // Returns only because the join does not wait for Discord.
    await complete()
    await sentTo(2)
    const events: string[] = []
    const closing = server.close().then(() => events.push('closed'))
    closed = true
    await new Promise((resolve) => setTimeout(resolve, 100))
    events.push('answered')
    answer.resolve({ kind: 'refused', code: 50278 })
    await closing

    expect(events).toEqual(['answered', 'closed'])
    const logged = logs.lines.join('\n')
    // The refusal was written, so the pool was still open.
    expect(logged).toContain('"code":50278')
    expect(logged).not.toContain('could not be turned off')
    expect(logged).not.toContain('dropped at shutdown')
  })

  it('is dropped, with a log line, when a closing server has waited 5 seconds', async () => {
    answerHost(new Promise(() => {}))
    await complete()
    await sentTo(2)

    const startedAt = performance.now()
    await server.close()
    closed = true

    const elapsed = performance.now() - startedAt
    expect(elapsed).toBeGreaterThanOrEqual(4_900)
    expect(elapsed).toBeLessThan(8_000)
    expect(logs.lines.join('\n')).toContain('dropped at shutdown')
  }, 15_000)
})
