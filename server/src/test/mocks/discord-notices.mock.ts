import { vi, type Mock } from 'vitest'
import type { DiscordNoticeSettings } from '@domain/entities/discord-notice-settings.entity'
import type { IDiscordNoticeSettingsRepository } from '@domain/repositories/discord-notice-settings.repository'
import type { DiscordNoticeSender } from '@domain/services/discord-notice-sender.interface'
import type { DiscordNoticesLogger } from '@application/use-cases/discord-notices/helpers/discord-notices-feature'

type MockOf<T> = { [K in keyof T]: T[K] extends (...args: never[]) => unknown ? Mock<T[K]> : never }

export type MockDiscordNoticeSender = MockOf<DiscordNoticeSender>
export type MockDiscordNoticeSettingsRepository = MockOf<IDiscordNoticeSettingsRepository>
export type MockDiscordNoticesLogger = MockOf<DiscordNoticesLogger>

export function createMockDiscordNoticeSettings(
  overrides: Partial<DiscordNoticeSettings> = {}
): DiscordNoticeSettings {
  return {
    userId: 'user-1',
    enabled: true,
    locale: 'en',
    dmChannelId: '900',
    disabledAt: null,
    disabledReason: null,
    ...overrides,
  }
}

/** A sender whose Discord accepts every code and delivers every message. */
export function createMockDiscordNoticeSender(): MockDiscordNoticeSender {
  return {
    completeInstall: vi
      .fn<DiscordNoticeSender['completeInstall']>()
      .mockResolvedValue({ kind: 'completed' }),
    send: vi
      .fn<DiscordNoticeSender['send']>()
      .mockResolvedValue({ kind: 'delivered', dmChannelId: '900' }),
  }
}

/** A repository where nobody has turned notices on. */
export function createMockDiscordNoticeSettingsRepository(): MockDiscordNoticeSettingsRepository {
  return {
    findByUserId: vi.fn<IDiscordNoticeSettingsRepository['findByUserId']>().mockResolvedValue(null),
    findEnabled: vi.fn<IDiscordNoticeSettingsRepository['findEnabled']>().mockResolvedValue([]),
    enable: vi
      .fn<IDiscordNoticeSettingsRepository['enable']>()
      .mockImplementation((data) => Promise.resolve(createMockDiscordNoticeSettings(data))),
    disable: vi.fn<IDiscordNoticeSettingsRepository['disable']>().mockResolvedValue(undefined),
    updateLocale: vi
      .fn<IDiscordNoticeSettingsRepository['updateLocale']>()
      .mockResolvedValue(undefined),
  }
}

export function createMockDiscordNoticesLogger(): MockDiscordNoticesLogger {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}
