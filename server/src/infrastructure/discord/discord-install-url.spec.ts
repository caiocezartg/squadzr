import { describe, expect, it } from 'vitest'
import { discordInstallUrl } from './discord-install-url'

describe('discordInstallUrl', () => {
  it('asks Discord to add the bot to the account and to come back with a code', () => {
    const url = new URL(
      discordInstallUrl({ clientId: '123', redirectUri: 'https://squadzr.app/settings' })
    )

    expect(url.origin + url.pathname).toBe('https://discord.com/oauth2/authorize')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: '123',
      integration_type: '1',
      scope: 'applications.commands',
      response_type: 'code',
      redirect_uri: 'https://squadzr.app/settings',
    })
  })
})
