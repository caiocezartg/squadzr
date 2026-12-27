import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDiscordNoticesFeature } from './discord-notices.factory'

const ENV = {
  CORS_ORIGIN: 'https://squadzr.app',
  DISCORD_BOT_TOKEN: 'fake-bot-token',
  DISCORD_CLIENT_ID: '123',
  DISCORD_CLIENT_SECRET: 'fake-client-secret',
  DISCORD_NOTICES_ENABLED: true,
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createDiscordNoticesFeature', () => {
  it.each([
    ['the switch is off, even with a token', { ...ENV, DISCORD_NOTICES_ENABLED: false }],
    ['there is no token, even with the switch on', { ...ENV, DISCORD_BOT_TOKEN: undefined }],
  ])('sends no notices when %s', (_label, env) => {
    expect(createDiscordNoticesFeature(env)).toBeNull()
  })

  it('exchanges the code with the very redirect the install URL carries', async () => {
    const fetchStub = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}'))
    vi.stubGlobal('fetch', fetchStub)
    const feature = createDiscordNoticesFeature(ENV)

    await expect(feature?.sender.completeInstall('code')).resolves.toEqual({ kind: 'completed' })

    const exchanged = new URLSearchParams(String(fetchStub.mock.calls[0]?.[1]?.body))
    const installed = new URL(feature!.installUrl).searchParams
    expect(installed.get('redirect_uri')).toBe('https://squadzr.app/settings')
    expect(exchanged.get('redirect_uri')).toBe(installed.get('redirect_uri'))
    expect(exchanged.get('client_id')).toBe(installed.get('client_id'))
  })
})
