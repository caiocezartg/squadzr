import { randomUUID } from 'node:crypto'
import { count, eq } from 'drizzle-orm'
import type { LightMyRequestResponse } from 'fastify'
import { expect } from 'vitest'
import {
  roomSchema,
  type GameDto,
  type GameSummaryDto,
  type Platform,
  type RoomDto,
} from '@squadzr/schemas'
import { buildSearchText, normalizeAliases } from '@domain/services/search-text'
import { games, roomMembers, rooms } from '@infrastructure/database/schema'
import type { TestUser } from './auth'
import type { TestServer } from './test-server'

export const DISCORD_INVITE = 'https://discord.gg/squadzr'

export interface InsertGameOptions {
  name?: string
  slug?: string
  coverUrl?: string
  thumbnailUrl?: string
  genres?: GameDto['genres']
  platforms?: Platform[]
  /** Raw aliases; the fixture normalizes them like the repository does. */
  aliases?: string[]
  popularity?: number
  listed?: boolean
  featuredRank?: number | null
  igdbId?: number | null
  minPlayers?: number
  maxPlayers?: number
}

export interface InsertedGame {
  readonly game: GameDto
  readonly summary: GameSummaryDto
}

/** A legacy Game is `listed: false`, with no `igdbId` and no genres. */
export async function insertGameFixture(
  server: TestServer,
  options: InsertGameOptions = {}
): Promise<InsertedGame> {
  const slug = options.slug ?? `game-${randomUUID().slice(0, 8)}`
  const coverUrl = options.coverUrl ?? `https://cdn.squadzr.test/${slug}.webp`
  const name = options.name ?? `Game ${slug}`
  const aliases = normalizeAliases(name, options.aliases ?? [])
  const [game] = await server.app.db
    .insert(games)
    .values({
      name,
      slug,
      aliases,
      searchText: buildSearchText(name, aliases),
      igdbId: options.igdbId ?? null,
      genres: options.genres ?? [],
      platforms: options.platforms ?? [],
      coverUrl,
      thumbnailUrl: options.thumbnailUrl ?? coverUrl,
      popularity: options.popularity ?? 0,
      // Catalog fixtures are listed by default; every flow that creates a
      // Squad needs a listed game to point at.
      listed: options.listed ?? true,
      featuredRank: options.featuredRank ?? null,
      minPlayers: options.minPlayers ?? 2,
      maxPlayers: options.maxPlayers ?? 5,
    })
    .returning()
  if (!game) throw new Error('Failed to insert game')
  const summary: GameSummaryDto = {
    id: game.id,
    name: game.name,
    slug: game.slug,
    genres: game.genres,
    aliases: game.aliases,
    coverUrl: game.coverUrl,
    coverThumbUrl: game.thumbnailUrl,
  }
  // `thumbnailUrl` is mapped to the contract's `coverThumbUrl` exactly once; only
  // the Squad's summary carries the aliases.
  const { aliases: _aliases, ...catalogFields } = summary
  return {
    game: {
      ...catalogFields,
      platforms: game.platforms,
      minPlayers: game.minPlayers,
      maxPlayers: game.maxPlayers,
      createdAt: game.createdAt.toISOString(),
      updatedAt: game.updatedAt.toISOString(),
    },
    summary,
  }
}

export async function insertGame(
  server: TestServer,
  maxPlayersOrOptions: number | InsertGameOptions = 5
): Promise<GameDto> {
  const options =
    typeof maxPlayersOrOptions === 'number'
      ? { maxPlayers: maxPlayersOrOptions }
      : maxPlayersOrOptions
  return (await insertGameFixture(server, options)).game
}

export interface CreateRoomBody {
  name?: string
  gameId: string
  maxPlayers?: number
  discordLink?: string
  /** Not part of the contract: a test sends it to prove the server never reads it. */
  discordCall?: { id: string; name: string }
  tags?: string[]
  language?: 'en' | 'pt-br'
  platform?: Platform | null
}

export function postRoom(
  server: TestServer,
  host: TestUser | null,
  body: CreateRoomBody
): Promise<LightMyRequestResponse> {
  return server.app.inject({
    method: 'POST',
    url: '/api/rooms',
    headers: host?.headers,
    payload: { name: 'Ranked squad', discordLink: DISCORD_INVITE, ...body },
  })
}

/** Creates a room over HTTP and fails the test unless the API answers 201. */
export async function createRoom(
  server: TestServer,
  host: TestUser,
  body: CreateRoomBody
): Promise<RoomDto> {
  const response = await postRoom(server, host, body)
  expect(response.statusCode, response.body).toBe(201)
  return roomSchema.parse(response.json<{ room: unknown }>().room)
}

export function roomAction(
  server: TestServer,
  user: TestUser | null,
  code: string,
  action: 'join' | 'leave'
): Promise<LightMyRequestResponse> {
  return server.app.inject({
    method: 'POST',
    url: `/api/rooms/${code}/${action}`,
    headers: user?.headers,
  })
}

export function get(
  server: TestServer,
  url: string,
  user: TestUser | null = null
): Promise<LightMyRequestResponse> {
  return server.app.inject({ method: 'GET', url, headers: user?.headers })
}

/** Joins every user in sequence and fails the test unless each join answers 200. */
export async function joinAll(server: TestServer, code: string, users: TestUser[]): Promise<void> {
  for (const user of users) {
    const response = await roomAction(server, user, code, 'join')
    expect(response.statusCode, response.body).toBe(200)
  }
}

/** Durable Membership as stored in PostgreSQL, independent of any HTTP projection. */
/** The members of a room, sorted by user id. */
export async function memberIds(server: TestServer, room: RoomDto): Promise<string[]> {
  const rows = await server.app.db
    .select({ userId: roomMembers.userId })
    .from(roomMembers)
    .where(eq(roomMembers.roomId, room.id))
  return rows.map((row) => row.userId).sort()
}

export async function countMembers(server: TestServer, roomId: string): Promise<number> {
  const [row] = await server.app.db
    .select({ total: count() })
    .from(roomMembers)
    .where(eq(roomMembers.roomId, roomId))
  return row?.total ?? 0
}

export async function findRoomRow(server: TestServer, roomId: string) {
  const [row] = await server.app.db.select().from(rooms).where(eq(rooms.id, roomId))
  return row ?? null
}

/** Places a room at exact instants (e.g. `lastActivityAt + 24h`); `readyAt: null` is Open. */
export async function setRoomLifecycle(
  server: TestServer,
  roomId: string,
  lifecycle: { createdAt: Date; lastActivityAt: Date; readyAt: Date | null }
): Promise<void> {
  // Keep created_at at or before the activity/readiness anchors the caller
  // chose, so the CHECK constraints hold regardless of the combination.
  const createdAt = new Date(
    Math.min(
      lifecycle.createdAt.getTime(),
      lifecycle.lastActivityAt.getTime(),
      lifecycle.readyAt?.getTime() ?? Number.POSITIVE_INFINITY
    )
  )
  await server.app.db
    .update(rooms)
    .set({
      createdAt,
      lastActivityAt: lifecycle.lastActivityAt,
      readyAt: lifecycle.readyAt,
      updatedAt: lifecycle.lastActivityAt,
    })
    .where(eq(rooms.id, roomId))
}
