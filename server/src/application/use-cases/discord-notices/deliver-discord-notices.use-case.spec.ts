import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  UserNotification,
  UserNotificationContent,
} from '@domain/entities/user-notification.entity'
import type {
  DiscordNotice,
  DiscordNoticeOutcome,
} from '@domain/services/discord-notice-sender.interface'
import {
  createMockDiscordNoticeSender,
  createMockDiscordNoticeSettings,
  createMockDiscordNoticeSettingsRepository,
  createMockDiscordNoticesLogger,
} from '@test/mocks'
import type { SquadDeparture } from '@domain/services/squad-release'
import type { NotifiedSquads } from './helpers/to-discord-notice'
import { DeliverDiscordNoticesUseCase } from './deliver-discord-notices.use-case'

const INVITE = 'https://discord.gg/squadzr'
const COVER = 'https://images.igdb.com/valorant.jpg'
const squad = {
  roomId: 'room-1',
  roomCode: 'ABC123',
  roomName: 'Ranked',
  gameName: 'VALORANT',
  gameCoverUrl: COVER,
}
const readySquad = {
  gameId: 'game-1',
  maxPlayers: 5,
  language: 'pt-br' as const,
  discordLink: INVITE,
}
const departure: SquadDeparture = {
  roomId: squad.roomId,
  roomCode: squad.roomCode,
  roomName: squad.roomName,
  gameId: 'game-2',
  gameName: squad.gameName,
  maxPlayers: 4,
  language: 'en',
  outcome: 'updated',
  removedUserIds: ['old-host', 'leaver'],
  remainingUserIds: ['ana'],
  previousHostId: 'old-host',
  newHostId: 'ana',
}
const SQUADS: NotifiedSquads = { readySquad, departures: [departure] }
const person = { name: 'Ana', image: null }

const CONTENTS = {
  room_ready: { type: 'room_ready', payload: { ...squad, players: [person] } },
  host_transferred: {
    type: 'host_transferred',
    payload: { ...squad, previousHost: person, reason: 'squad_completed' },
  },
  member_left: {
    type: 'member_left',
    payload: { ...squad, member: person, reason: 'squad_completed' },
  },
  room_closed: {
    type: 'room_closed',
    payload: { ...squad, previousHost: person, reason: 'no_eligible_host' },
  },
  room_closed_by_admin: {
    type: 'room_closed_by_admin',
    payload: { ...squad, reason: 'Offensive name' },
  },
} satisfies Record<string, UserNotificationContent>

function notificationFor(
  userId: string,
  type: keyof typeof CONTENTS = 'room_ready'
): UserNotification {
  return {
    id: `${type}-${userId}`,
    userId,
    roomId: squad.roomId,
    title: 'title',
    message: 'message',
    readAt: null,
    createdAt: new Date('2026-12-26T12:00:00Z'),
    ...CONTENTS[type],
  }
}

let settings: ReturnType<typeof createMockDiscordNoticeSettingsRepository>
let sender: ReturnType<typeof createMockDiscordNoticeSender>
let logger: ReturnType<typeof createMockDiscordNoticesLogger>
let useCase: DeliverDiscordNoticesUseCase

/** Turns notices on for these people, each with a channel named after them. */
function optIn(...userIds: string[]): void {
  settings.findEnabled.mockImplementation((asked) =>
    Promise.resolve(
      userIds
        .filter((userId) => asked.includes(userId))
        .map((userId) => createMockDiscordNoticeSettings({ userId, dmChannelId: `dm-${userId}` }))
    )
  )
}

async function deliver(
  notifications: UserNotification[],
  squads: NotifiedSquads = SQUADS
): Promise<void> {
  useCase.execute({ notifications, ...squads })
  await useCase.drain(1_000)
}

const channelsSentTo = () => sender.send.mock.calls.map(([recipient]) => recipient)

beforeEach(() => {
  settings = createMockDiscordNoticeSettingsRepository()
  sender = createMockDiscordNoticeSender()
  logger = createMockDiscordNoticesLogger()
  useCase = new DeliverDiscordNoticesUseCase(settings, { sender, installUrl: 'unused' }, logger)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('DeliverDiscordNoticesUseCase', () => {
  it.each<[keyof typeof CONTENTS, DiscordNotice]>([
    [
      'room_ready',
      {
        type: 'room_ready',
        squadName: 'Ranked',
        gameName: 'VALORANT',
        squadCode: 'ABC123',
        preview: { gameId: 'game-1', filled: 5, total: 5, language: 'pt-br' },
        discordLink: INVITE,
      },
    ],
    [
      'host_transferred',
      {
        type: 'host_transferred',
        squadName: 'Ranked',
        gameName: 'VALORANT',
        squadCode: 'ABC123',
        // The slots after the Squad Release: one member stayed.
        preview: { gameId: 'game-2', filled: 1, total: 4, language: 'en' },
      },
    ],
    [
      'room_closed',
      { type: 'room_closed', squadName: 'Ranked', gameName: 'VALORANT', gameCoverUrl: COVER },
    ],
    [
      'room_closed_by_admin',
      {
        type: 'room_closed_by_admin',
        squadName: 'Ranked',
        gameName: 'VALORANT',
        gameCoverUrl: COVER,
        reason: 'Offensive name',
      },
    ],
  ])('sends %s with its own content, the invite only on room_ready', async (type, notice) => {
    optIn('ana')

    await deliver([notificationFor('ana', type)])

    expect(sender.send.mock.calls).toEqual([[{ dmChannelId: 'dm-ana' }, notice, 'en']])
  })

  it('sends a notice without what it is not told about the Squads', async () => {
    optIn('ana')

    await deliver(
      [notificationFor('ana', 'room_ready'), notificationFor('ana', 'host_transferred')],
      {}
    )

    expect(sender.send.mock.calls.map(([, notice]) => notice)).toEqual([
      expect.objectContaining({ type: 'room_ready', preview: null, discordLink: null }),
      expect.objectContaining({ type: 'host_transferred', preview: null }),
    ])
  })

  it('keeps member_left in the bell', async () => {
    optIn('ana')

    await deliver([notificationFor('ana', 'member_left')])

    expect(settings.findEnabled).not.toHaveBeenCalled()
    expect(sender.send).not.toHaveBeenCalled()
  })

  it('writes to each person in their stored language', async () => {
    settings.findEnabled.mockResolvedValue([
      createMockDiscordNoticeSettings({ userId: 'ana', locale: 'pt-BR' }),
      createMockDiscordNoticeSettings({ userId: 'bob', locale: 'en' }),
    ])

    await deliver([notificationFor('ana'), notificationFor('bob')])

    expect(sender.send.mock.calls.map(([, , locale]) => locale)).toEqual(['pt-BR', 'en'])
  })

  it('sends nothing to a person whose notices are off', async () => {
    optIn('ana')

    await deliver([notificationFor('ana'), notificationFor('bob')])

    expect(channelsSentTo()).toEqual([{ dmChannelId: 'dm-ana' }])
  })

  it('turns notices off for the refused person only', async () => {
    optIn('ana', 'bob')
    sender.send.mockImplementation((recipient) =>
      Promise.resolve(
        'dmChannelId' in recipient && recipient.dmChannelId === 'dm-ana'
          ? { kind: 'refused', code: 50278 }
          : { kind: 'delivered', dmChannelId: 'dm-bob' }
      )
    )

    await deliver([notificationFor('ana'), notificationFor('bob')])

    expect(settings.disable.mock.calls).toEqual([['ana', 'refused']])
    expect(logger.warn.mock.calls).toEqual([
      [
        { notificationId: 'room_ready-ana', type: 'room_ready', outcome: 'refused', code: 50278 },
        expect.any(String),
      ],
    ])
  })

  it.each<DiscordNoticeOutcome>([
    { kind: 'rate_limited', retryAfterMs: 60_000 },
    { kind: 'unreachable', status: 500 },
  ])('leaves notices on after a transient failure: $kind', async (outcome) => {
    optIn('ana')
    sender.send.mockResolvedValue(outcome)

    await deliver([notificationFor('ana')])

    expect(settings.disable).not.toHaveBeenCalled()
    expect(sender.send).toHaveBeenCalledOnce()
    expect(logger.warn).toHaveBeenCalledOnce()
  })

  it('goes on with the others when one delivery throws, and does not log what it threw', async () => {
    optIn('ana', 'bob')
    sender.send.mockRejectedValueOnce(new Error(`could not send ${INVITE}`))

    await deliver([notificationFor('ana'), notificationFor('bob')])

    expect(channelsSentTo()).toEqual([{ dmChannelId: 'dm-ana' }, { dmChannelId: 'dm-bob' }])
    expect(logger.error).toHaveBeenCalledOnce()
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain(INVITE)
  })

  it('survives a database that cannot be read, or written after a refusal', async () => {
    settings.findEnabled.mockRejectedValueOnce(new Error('database down'))
    useCase.execute({ notifications: [notificationFor('ana')], ...SQUADS })
    await vi.waitFor(() => expect(logger.error).toHaveBeenCalledOnce())
    expect(sender.send).not.toHaveBeenCalled()

    optIn('ana')
    sender.send.mockResolvedValue({ kind: 'refused', code: 50007 })
    settings.disable.mockRejectedValue(new Error('database down'))
    await deliver([notificationFor('ana')])

    expect(logger.error).toHaveBeenCalledTimes(2)
  })

  it('does nothing on a server that sends no notices', async () => {
    useCase = new DeliverDiscordNoticesUseCase(settings, null, logger)

    await deliver([notificationFor('ana')])

    expect(settings.findEnabled).not.toHaveBeenCalled()
  })

  it('never logs the invite, the message or the names', async () => {
    optIn('ana', 'bob')
    sender.send.mockResolvedValueOnce({ kind: 'unreachable', status: 500 })

    await deliver([notificationFor('ana'), notificationFor('bob', 'room_closed_by_admin')])

    const logged = JSON.stringify([
      logger.info.mock.calls,
      logger.warn.mock.calls,
      logger.error.mock.calls,
    ])
    for (const secret of [INVITE, 'Ranked', 'VALORANT', 'Offensive name']) {
      expect(logged).not.toContain(secret)
    }
  })
})

describe('DeliverDiscordNoticesUseCase.drain', () => {
  it('returns at once when nothing is in progress', async () => {
    await useCase.drain(60_000)

    expect(logger.warn).not.toHaveBeenCalled()
  })

  it('waits for a delivery in progress', async () => {
    optIn('ana')
    const answer = Promise.withResolvers<DiscordNoticeOutcome>()
    sender.send.mockReturnValue(answer.promise)
    useCase.execute({ notifications: [notificationFor('ana')], ...SQUADS })

    let drained = false
    const drain = useCase.drain(60_000).then(() => {
      drained = true
    })
    await vi.waitFor(() => expect(sender.send).toHaveBeenCalledOnce())
    expect(drained).toBe(false)
    answer.resolve({ kind: 'delivered', dmChannelId: 'dm-ana' })
    await drain

    expect(logger.warn).not.toHaveBeenCalled()
    expect(logger.info).toHaveBeenCalledOnce()
  })

  it('drops what is still in progress at the limit, with a log line, and touches the database no more', async () => {
    vi.useFakeTimers()
    optIn('ana', 'bob')
    const answer = Promise.withResolvers<DiscordNoticeOutcome>()
    sender.send.mockReturnValueOnce(answer.promise)
    useCase.execute({
      notifications: [notificationFor('ana'), notificationFor('bob')],
      ...SQUADS,
    })

    const drain = useCase.drain(5_000)
    await vi.advanceTimersByTimeAsync(5_000)
    await drain
    answer.resolve({ kind: 'refused', code: 50278 })
    await vi.advanceTimersByTimeAsync(0)

    expect(logger.warn.mock.calls).toEqual([
      [{ notificationIds: ['room_ready-ana'] }, expect.any(String)],
    ])
    expect(settings.disable).not.toHaveBeenCalled()
  })

  it('starts nothing once drained', async () => {
    optIn('ana')
    await useCase.drain(1_000)

    useCase.execute({ notifications: [notificationFor('ana')], ...SQUADS })

    expect(settings.findEnabled).not.toHaveBeenCalled()
  })
})
