/** Where the viewer's Discord Notices live in the API, and in the query cache of server and browser. */
export const NOTICES_PATH = '/api/discord-notices'

/**
 * One entry per viewer. The browser's cache outlives a session that changes in another tab, so the key is
 * what keeps one person's status from the next.
 */
export const noticesStatusQueryKey = (viewerId: string) => ['discord-notices', viewerId] as const
