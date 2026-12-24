import type { PublicPagePath } from '@/i18n/public-paths'

/**
 * Where the About page lives in English; the route folder `app/(legal)/about` carries the same name,
 * and its Portuguese twin lives under `app/(legal)/pt-br/about`.
 */
export const ABOUT_PATH = '/about' as const satisfies PublicPagePath

/**
 * The rules the About page lists, in order, each a term and a fact in `about.rules`. Their values come
 * from the server and the API contract: squads of 2 to 40 players (`createRoomInputSchema`), one Open
 * Squad hosted and three held at once, the hosted one included (`ROOM.CREATE_LIMIT` and
 * `ROOM.JOIN_LIMIT`), and 6-character codes (`ROOM.CODE_LENGTH`).
 */
export const ABOUT_RULES = ['price', 'signIn', 'squadSize', 'hosted', 'joined', 'code'] as const

export type AboutRule = (typeof ABOUT_RULES)[number]
