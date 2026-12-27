export interface DiscordInstallUrlOptions {
  readonly clientId: string
  readonly redirectUri: string
}

/** The application is added to a person's account, not to a server. */
const USER_INSTALL = '1'

/**
 * Where a person adds the bot to their own Discord account. Discord then returns to `redirectUri` with the
 * `code` the server must exchange.
 */
export function discordInstallUrl({ clientId, redirectUri }: DiscordInstallUrlOptions): string {
  const query = new URLSearchParams({
    client_id: clientId,
    integration_type: USER_INSTALL,
    scope: 'applications.commands',
    response_type: 'code',
    redirect_uri: redirectUri,
  })
  return `https://discord.com/oauth2/authorize?${query}`
}
