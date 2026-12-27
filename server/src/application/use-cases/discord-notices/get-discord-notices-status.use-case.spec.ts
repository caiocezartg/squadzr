import { beforeEach, describe, expect, it } from 'vitest'
import {
  createMockDiscordNoticeSender,
  createMockDiscordNoticeSettings,
  createMockDiscordNoticeSettingsRepository,
} from '@test/mocks'
import { GetDiscordNoticesStatusUseCase } from './get-discord-notices-status.use-case'

const installUrl = 'https://discord.com/oauth2/authorize?client_id=1'
const feature = { sender: createMockDiscordNoticeSender(), installUrl }

let settings: ReturnType<typeof createMockDiscordNoticeSettingsRepository>

beforeEach(() => {
  settings = createMockDiscordNoticeSettingsRepository()
})

const status = (of: typeof feature | null = feature) =>
  new GetDiscordNoticesStatusUseCase(settings, of).execute({ userId: 'user-1' })

describe('GetDiscordNoticesStatusUseCase', () => {
  it('reports notices off, with no reason, to a person who never turned them on', async () => {
    await expect(status()).resolves.toEqual({
      available: true,
      enabled: false,
      disabledReason: null,
      installUrl,
    })
  })

  it('reports notices on', async () => {
    settings.findByUserId.mockResolvedValue(createMockDiscordNoticeSettings())

    await expect(status()).resolves.toMatchObject({ enabled: true, disabledReason: null })
  })

  it.each(['user', 'refused'] as const)('says notices were turned off by %s', async (reason) => {
    settings.findByUserId.mockResolvedValue(
      createMockDiscordNoticeSettings({
        enabled: false,
        disabledAt: new Date(),
        disabledReason: reason,
      })
    )

    await expect(status()).resolves.toMatchObject({ enabled: false, disabledReason: reason })
  })

  it('reports the feature as unavailable, even to a person whose notices were on', async () => {
    settings.findByUserId.mockResolvedValue(createMockDiscordNoticeSettings())

    await expect(status(null)).resolves.toEqual({
      available: false,
      enabled: false,
      disabledReason: null,
      installUrl: null,
    })
    expect(settings.findByUserId).not.toHaveBeenCalled()
  })
})
