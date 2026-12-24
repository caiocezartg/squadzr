/**
 * Deterministic domain fixtures for the squad-flow tests. Dates are computed
 * relative to the moment the module is imported so relative-time rendering
 * ("2h ago") stays stable for the duration of a test file.
 */

import type {
  Game,
  GamesResponse,
  Player,
  PopularGamesResponse,
  RoomResponse,
  RoomsResponse,
  Squad,
  UserNotification,
} from '@/types'
import { MEMBER_PREVIEW_LIMIT } from '@squadzr/schemas'
import type { WsServerEventPayload } from '@squadzr/schemas/ws'

/**
 * A Squad's member preview: the host first (`user-9` Mia unless given), then guests, at most
 * MEMBER_PREVIEW_LIMIT entries.
 */
export function previewMembers(
  count: number,
  host: Squad['memberPreview'][number] = { id: 'user-9', name: 'Mia', image: null }
): Squad['memberPreview'] {
  return Array.from({ length: Math.min(count, MEMBER_PREVIEW_LIMIT) }, (_, i) =>
    i === 0
      ? { id: host.id, name: host.name, image: host.image }
      : {
          id: `guest-${i}`,
          name: `Guest ${i}`,
          image: `https://cdn.squadzr.test/players/guest-${i}.png`,
        }
  )
}

/** ISO 8601 string, as transport dates travel in JSON. */
function hoursAgo(hours: number): string {
  // Two extra minutes of margin keep the rendered label exactly "Xh ago".
  return new Date(Date.now() - hours * 3_600_000 - 120_000).toISOString()
}

export const gameLol: Game = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'League of Legends',
  slug: 'lol',
  genres: [{ slug: 'moba', name: 'MOBA' }],
  platforms: ['pc'],
  coverUrl: 'https://cdn.squadzr.test/covers/lol.jpg',
  coverThumbUrl: 'https://cdn.squadzr.test/covers/lol-thumb.jpg',
  minPlayers: 1,
  maxPlayers: 5,
  createdAt: hoursAgo(24),
  updatedAt: hoursAgo(24),
}

export const gameCs2: Game = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Counter-Strike 2',
  slug: 'cs2',
  genres: [{ slug: 'shooter', name: 'Shooter' }],
  platforms: ['pc', 'ps5', 'xbox-series'],
  coverUrl: 'https://cdn.squadzr.test/covers/cs2.jpg',
  coverThumbUrl: 'https://cdn.squadzr.test/covers/cs2-thumb.jpg',
  minPlayers: 1,
  maxPlayers: 5,
  createdAt: hoursAgo(24),
  updatedAt: hoursAgo(24),
}

/** Game summary every Squad carries next to `gameId` (CCC-92). */
export const gameLolSummary = {
  id: gameLol.id,
  name: gameLol.name,
  slug: gameLol.slug,
  genres: [{ slug: 'moba', name: 'MOBA' }],
  aliases: ['lol'],
  coverUrl: gameLol.coverUrl,
  coverThumbUrl: 'https://cdn.squadzr.test/covers/lol-thumb.jpg',
}

export const gameCs2Summary = {
  id: gameCs2.id,
  name: gameCs2.name,
  slug: gameCs2.slug,
  genres: [{ slug: 'shooter', name: 'Shooter' }],
  aliases: ['cs2'],
  coverUrl: gameCs2.coverUrl,
  coverThumbUrl: 'https://cdn.squadzr.test/covers/cs2-thumb.jpg',
}

export const boardGames: GamesResponse = {
  games: [gameLol, gameCs2],
}

/** The landing's popular games read: a total larger than the returned page. */
export const popularGames: PopularGamesResponse = {
  totalGames: 42,
  games: [
    { game: gameLol, openSquadCount: 4, topTags: ['ranked', 'chill'] },
    { game: gameCs2, openSquadCount: 0, topTags: [] },
  ],
}

/** Open squad with free slots — joinable by a signed-in user. */
export const openSquad: Squad = {
  id: 'aaaaaaaa-0000-4000-8000-000000000001',
  code: 'ABC123',
  name: 'Ranked grind',
  hostId: 'user-9',
  gameId: gameLol.id,
  game: gameLolSummary,
  maxPlayers: 5,
  // The API withholds the invite until the Squad is Ready (#208).
  discordLink: null,
  discordCall: { name: 'Open call' },
  tags: ['ranked', 'chill'],
  language: 'en',
  platform: null,
  memberCount: 1,
  memberPreview: previewMembers(1),
  isMember: false,
  createdAt: hoursAgo(2),
  updatedAt: hoursAgo(2),
}

/** Squad already at capacity — join is disabled for non-members. */
export const fullSquad: Squad = {
  id: 'aaaaaaaa-0000-4000-8000-000000000002',
  code: 'XYZ789',
  name: 'Full lobby',
  hostId: 'user-9',
  gameId: gameCs2.id,
  game: gameCs2Summary,
  maxPlayers: 4,
  discordLink: null,
  discordCall: null,
  tags: [],
  language: 'pt-br',
  platform: null,
  memberCount: 4,
  memberPreview: previewMembers(4),
  isMember: false,
  createdAt: hoursAgo(4),
  updatedAt: hoursAgo(4),
}

/** Squad the signed-in user already belongs to. */
export const memberSquad: Squad = {
  id: 'aaaaaaaa-0000-4000-8000-000000000003',
  code: 'MEM111',
  name: 'Casual five stack',
  hostId: 'user-9',
  gameId: gameLol.id,
  game: gameLolSummary,
  maxPlayers: 4,
  discordLink: null,
  discordCall: null,
  tags: ['chill'],
  language: 'pt-br',
  platform: null,
  memberCount: 3,
  memberPreview: previewMembers(3),
  isMember: true,
  createdAt: hoursAgo(6),
  updatedAt: hoursAgo(6),
}

export const boardSquads: RoomsResponse = {
  rooms: [openSquad, fullSquad, memberSquad],
}

export function squadsForPagination(): RoomsResponse {
  const squads = Array.from({ length: 7 }, (_, i) => {
    const index = i + 1
    const squad: Squad = {
      id: `aaaaaaaa-0000-4000-8000-00000000001${index}`,
      code: `P${String(index).padStart(5, '0')}`,
      name: `Page squad ${index}`,
      hostId: 'user-9',
      gameId: gameLol.id,
      game: gameLolSummary,
      maxPlayers: 5,
      discordLink: null,
      discordCall: null,
      tags: [],
      language: 'en',
      platform: null,
      memberCount: 1,
      memberPreview: previewMembers(1),
      isMember: false,
      createdAt: hoursAgo(index + 5),
      updatedAt: hoursAgo(index + 5),
    }
    return squad
  })
  return { rooms: squads }
}

export const LOBBY_DISCORD_LINK = 'https://discord.gg/lobby'

export const lobbySquad: Squad = {
  id: 'aaaaaaaa-0000-4000-8000-000000000004',
  code: 'LOBBY1',
  name: 'Squad ready check',
  hostId: 'user-1',
  gameId: gameLol.id,
  game: gameLolSummary,
  maxPlayers: 3,
  discordLink: null,
  discordCall: { name: 'Squad call' },
  tags: ['squad'],
  language: 'en',
  platform: null,
  memberPreview: [{ id: 'user-1', name: 'Caio', image: null }],
  createdAt: hoursAgo(1),
  updatedAt: hoursAgo(1),
}

export const hostPlayer: Player = {
  id: 'user-1',
  name: 'Caio',
  image: null,
  isHost: true,
}

export const guestPlayer: Player = {
  id: 'user-2',
  name: 'Ana',
  image: 'https://cdn.squadzr.test/players/ana.png',
  isHost: false,
}

export const lobbySquadResponse: RoomResponse = {
  room: lobbySquad,
  players: [hostPlayer],
}

export const createdSquad: Squad = {
  id: 'aaaaaaaa-0000-4000-8000-000000000006',
  code: 'NEW001',
  name: 'Created squad',
  hostId: 'user-1',
  gameId: gameLol.id,
  game: gameLolSummary,
  maxPlayers: 5,
  discordLink: null,
  discordCall: { name: 'Created call' },
  tags: ['ranked'],
  language: 'pt-br',
  platform: null,
  memberCount: 1,
  memberPreview: previewMembers(1, hostPlayer),
  isMember: true,
  createdAt: hoursAgo(0),
  updatedAt: hoursAgo(0),
}

type LobbySnapshot = WsServerEventPayload<'room_snapshot'>

/**
 * Authoritative squad snapshot as the server sends it after every subscribe or resubscribe: member
 * projection, complete roster, readiness, expiration and per-member Presence.
 */
export function lobbySnapshot(overrides: Partial<LobbySnapshot> = {}): LobbySnapshot {
  const players = overrides.players ?? [hostPlayer, guestPlayer]
  return {
    room: {
      ...lobbySquad,
      memberCount: 2,
      memberPreview: players
        .slice(0, MEMBER_PREVIEW_LIMIT)
        .map(({ id, name, image }) => ({ id, name, image })),
      isMember: true,
    },
    players,
    readyAt: null,
    expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    presence: [
      { playerId: hostPlayer.id, online: true, offlineSince: null },
      { playerId: guestPlayer.id, online: false, offlineSince: null },
    ],
    ...overrides,
  }
}

/** Snapshot of a full room whose last Membership made it ready. */
export function readyLobbySnapshot(overrides: Partial<LobbySnapshot> = {}): LobbySnapshot {
  const base = lobbySnapshot({
    readyAt: new Date().toISOString(),
    presence: [
      { playerId: hostPlayer.id, online: true, offlineSince: null },
      { playerId: guestPlayer.id, online: true, offlineSince: null },
    ],
    ...overrides,
  })
  return {
    ...base,
    room: overrides.room ?? { ...base.room, discordLink: LOBBY_DISCORD_LINK },
  }
}

/** A `room_ready` notification: the one with a Discord invite and the roster. */
export type RoomReadyNotification = Extract<UserNotification, { type: 'room_ready' }>

export const squadReadyNotification: RoomReadyNotification = {
  id: '9b2f7a1e-4c3d-4e5f-8a6b-1c2d3e4f5a6b',
  userId: 'user-1',
  type: 'room_ready',
  title: 'Your squad is ready',
  message: 'Squad ready check is full. The Discord invite is available.',
  payload: {
    roomId: lobbySquad.id,
    roomCode: lobbySquad.code,
    roomName: lobbySquad.name,
    gameName: gameLol.name,
    players: [{ name: hostPlayer.name, image: hostPlayer.image }],
    discordLink: LOBBY_DISCORD_LINK,
  },
  readAt: null,
  createdAt: hoursAgo(0),
}

const squadNotificationFields = {
  userId: 'user-1',
  readAt: null,
  createdAt: hoursAgo(0),
}
const squadNotificationPayload = {
  roomId: lobbySquad.id,
  roomCode: lobbySquad.code,
  roomName: lobbySquad.name,
  gameName: gameLol.name,
}

/** The viewer inherited the Squad because its owner left (a Squad Release). */
export const hostTransferredNotification: Extract<UserNotification, { type: 'host_transferred' }> =
  {
    ...squadNotificationFields,
    id: 'a1b2c3d4-0001-4e5f-8a6b-1c2d3e4f5a6b',
    type: 'host_transferred',
    title: 'You are the new squad owner',
    message: 'You now own the squad.',
    payload: {
      ...squadNotificationPayload,
      previousHost: { name: hostPlayer.name, image: hostPlayer.image },
      reason: 'squad_completed',
    },
  }

/** A member of the viewer's Squad left for another one of theirs that filled. */
export const memberLeftNotification: Extract<UserNotification, { type: 'member_left' }> = {
  ...squadNotificationFields,
  id: 'a1b2c3d4-0002-4e5f-8a6b-1c2d3e4f5a6b',
  type: 'member_left',
  title: 'A member left your squad',
  message: 'A member left the squad.',
  payload: {
    ...squadNotificationPayload,
    member: { name: guestPlayer.name, image: null },
    reason: 'squad_completed',
  },
}

/** An admin closed the viewer's Squad and gave a reason. */
export const roomClosedByAdminNotification: Extract<
  UserNotification,
  { type: 'room_closed_by_admin' }
> = {
  ...squadNotificationFields,
  id: 'a1b2c3d4-0005-4e5f-8a6b-1c2d3e4f5a6b',
  type: 'room_closed_by_admin',
  title: 'Squad closed',
  message: 'The squad was closed by moderation.',
  payload: {
    ...squadNotificationPayload,
    reason: 'Offensive squad name',
  },
}

/** The viewer's Squad was closed: nobody who stayed could take over. */
export const roomClosedNotification: Extract<UserNotification, { type: 'room_closed' }> = {
  ...squadNotificationFields,
  id: 'a1b2c3d4-0003-4e5f-8a6b-1c2d3e4f5a6b',
  type: 'room_closed',
  title: 'Squad closed',
  message: 'The squad was closed.',
  payload: {
    ...squadNotificationPayload,
    previousHost: { name: hostPlayer.name, image: hostPlayer.image },
    reason: 'no_eligible_host',
  },
}
