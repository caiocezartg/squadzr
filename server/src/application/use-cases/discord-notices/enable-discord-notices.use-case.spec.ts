import { beforeEach, describe, expect, it } from 'vitest'
import type {
  DiscordInstallOutcome,
  DiscordNoticeOutcome,
} from '@domain/services/discord-notice-sender.interface'
import {
  createMockDiscordNoticeSender,
  createMockDiscordNoticeSettings,
  createMockDiscordNoticeSettingsRepository,
  createMockDiscordNoticesLogger,
  createMockUserRepository,
} from '@test/mocks'
import { EnableDiscordNoticesUseCase } from './enable-discord-notices.use-case'

const INSTALL_URL = 'https://discord.com/oauth2/authorize?client_id=1'
const ON = { available: true, enabled: true, disabledReason: null, installUrl: INSTALL_URL }

let settings: ReturnType<typeof createMockDiscordNoticeSettingsRepository>
let users: ReturnType<typeof createMockUserRepository>
let sender: ReturnType<typeof createMockDiscordNoticeSender>
let logger: ReturnType<typeof createMockDiscordNoticesLogger>
let useCase: EnableDiscordNoticesUseCase

beforeEach(() => {
  settings = createMockDiscordNoticeSettingsRepository()
  users = createMockUserRepository()
  users.findDiscordAccountId.mockResolvedValue('4242')
  sender = createMockDiscordNoticeSender()
  logger = createMockDiscordNoticesLogger()
  useCase = new EnableDiscordNoticesUseCase(
    settings,
    users,
    { sender, installUrl: INSTALL_URL },
    logger
  )
})

const enable = (code?: string) => useCase.execute({ userId: 'user-1', locale: 'pt-BR', code })

describe('EnableDiscordNoticesUseCase', () => {
  it('exchanges the code, confirms on the account of the person and only then turns notices on', async () => {
    sender.send.mockResolvedValue({ kind: 'delivered', dmChannelId: '777' })

    await expect(enable('install-code')).resolves.toEqual(ON)

    expect(sender.completeInstall.mock.calls).toEqual([['install-code']])
    expect(users.findDiscordAccountId).toHaveBeenCalledWith('user-1')
    expect(sender.send.mock.calls).toEqual([
      [{ discordUserId: '4242' }, { type: 'notices_enabled' }, 'pt-BR'],
    ])
    expect(settings.enable.mock.calls).toEqual([
      [
        {
          userId: 'user-1',
          locale: 'pt-BR',
          dmChannelId: '777',
        },
      ],
    ])
    const [exchanged] = sender.completeInstall.mock.invocationCallOrder
    const [sent] = sender.send.mock.invocationCallOrder
    expect(exchanged).toBeLessThan(sent!)
  })

  it('turns notices back on without a code', async () => {
    settings.findByUserId.mockResolvedValue(
      createMockDiscordNoticeSettings({
        enabled: false,
        disabledAt: new Date(),
        disabledReason: 'user',
      })
    )

    await expect(enable()).resolves.toEqual(ON)

    expect(sender.completeInstall).not.toHaveBeenCalled()
    expect(sender.send).toHaveBeenCalledOnce()
  })

  it('returns the current state and asks Discord nothing when notices are already on', async () => {
    settings.findByUserId.mockResolvedValue(createMockDiscordNoticeSettings())

    await expect(enable('install-code')).resolves.toEqual(ON)

    expect(sender.completeInstall).not.toHaveBeenCalled()
    expect(sender.send).not.toHaveBeenCalled()
    expect(settings.enable).not.toHaveBeenCalled()
  })

  it.each<[string, DiscordInstallOutcome, object]>([
    ['a refused code', { kind: 'invalid_code' }, { code: 'INVALID_DISCORD_CODE', statusCode: 422 }],
    [
      'a rate limited exchange',
      { kind: 'rate_limited', retryAfterMs: 5_000 },
      { code: 'DISCORD_UNAVAILABLE', statusCode: 503, retryAfterMs: 5_000 },
    ],
    [
      'an unreachable Discord',
      { kind: 'unreachable', status: 500 },
      { code: 'DISCORD_UNAVAILABLE', statusCode: 503, retryAfterMs: undefined },
    ],
  ])('sends nothing and leaves notices off after %s', async (_label, outcome, error) => {
    sender.completeInstall.mockResolvedValue(outcome)

    await expect(enable('install-code')).rejects.toMatchObject(error)

    expect(sender.send).not.toHaveBeenCalled()
    expect(settings.enable).not.toHaveBeenCalled()
  })

  it.each<[string, DiscordNoticeOutcome, object]>([
    ['refused', { kind: 'refused', code: 50278 }, { code: 'DISCORD_DM_REFUSED', statusCode: 422 }],
    [
      'rate limited',
      { kind: 'rate_limited', retryAfterMs: 9_000 },
      { code: 'DISCORD_UNAVAILABLE', statusCode: 503, retryAfterMs: 9_000 },
    ],
    [
      'lost to an outage',
      { kind: 'unreachable' },
      { code: 'DISCORD_UNAVAILABLE', statusCode: 503, retryAfterMs: undefined },
    ],
  ])('leaves notices off when the confirmation is %s', async (_label, outcome, error) => {
    sender.send.mockResolvedValue(outcome)

    await expect(enable()).rejects.toMatchObject(error)

    expect(settings.enable).not.toHaveBeenCalled()
    expect(settings.disable).not.toHaveBeenCalled()
  })

  it('logs why Discord said no, without the code or the account', async () => {
    sender.send.mockResolvedValue({ kind: 'refused', code: 50007 })

    await expect(enable('install-code')).rejects.toThrow()

    expect(logger.warn.mock.calls).toEqual([
      [{ step: 'confirmation', outcome: 'refused', code: 50007 }, expect.any(String)],
    ])
  })

  it('answers USER_NOT_FOUND when the account was deleted meanwhile', async () => {
    settings.enable.mockResolvedValue(null)

    await expect(enable()).rejects.toMatchObject({ code: 'USER_NOT_FOUND', statusCode: 404 })
  })

  it('refuses a person without a Discord account before spending the code', async () => {
    users.findDiscordAccountId.mockResolvedValue(null)

    await expect(enable('install-code')).rejects.toMatchObject({
      code: 'DISCORD_NOTICES_UNAVAILABLE',
    })

    expect(sender.completeInstall).not.toHaveBeenCalled()
  })

  it('answers DISCORD_NOTICES_UNAVAILABLE on a server that sends no notices', async () => {
    useCase = new EnableDiscordNoticesUseCase(settings, users, null, logger)

    await expect(enable()).rejects.toMatchObject({
      code: 'DISCORD_NOTICES_UNAVAILABLE',
      statusCode: 503,
    })
  })
})
