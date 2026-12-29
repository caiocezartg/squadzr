/** Every fixed segment of the site's pages and of the API's routes. */
const KNOWN_SEGMENTS = new Set([
  // Pages.
  'about',
  'admin',
  'audit',
  'catalog',
  'games',
  'privacy',
  'pt-br',
  'runs',
  'settings',
  'squads',
  'terms',
  'users',
  // API routes.
  'activity',
  'api',
  'auth',
  'catalog-import',
  'close',
  'discord',
  'discord-notices',
  'discord-preview',
  'get-session',
  'invites',
  'join',
  'leave',
  'me',
  'messages',
  'my',
  'notifications',
  'overview',
  'popular',
  'profile',
  'read',
  'read-all',
  'role',
  'rooms',
  'slug',
  'summary',
])

/**
 * The path with every segment that is not a fixed one replaced by `:id`. A Lobby's path holds the code that
 * lets anyone into its Squad, and others hold ids, so a path is masked before it is logged or reported. A new
 * route that is missing above is masked too much, never too little.
 */
export function maskPath(path: string): string {
  const [pathname = ''] = path.split(/[?#]/)
  return pathname
    .split('/')
    .map((segment) => (segment === '' || KNOWN_SEGMENTS.has(segment) ? segment : ':id'))
    .join('/')
}
