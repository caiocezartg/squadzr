/** The Discord Notices status of the signed-in viewer, as `GET /api/discord-notices` answers it. */

import { discordNoticesStatusSchema, type DiscordNoticesStatusDto } from '@squadzr/schemas'
import { httpOk, onHttp } from './http-router'

export const INSTALL_URL =
  'https://discord.com/oauth2/authorize?client_id=1&integration_type=1&scope=applications.commands'

/** Notices this server can send, off, for a person who never turned them on. */
export const noticesOff: DiscordNoticesStatusDto = {
  available: true,
  enabled: false,
  disabledReason: null,
  installUrl: INSTALL_URL,
}

export const noticesOn: DiscordNoticesStatusDto = { ...noticesOff, enabled: true }

export const noticesUnavailable: DiscordNoticesStatusDto = {
  available: false,
  enabled: false,
  disabledReason: null,
  installUrl: null,
}

export function serveNoticesStatus(status: DiscordNoticesStatusDto): void {
  onHttp('GET', '/api/discord-notices', () => httpOk(discordNoticesStatusSchema.parse(status)))
}
