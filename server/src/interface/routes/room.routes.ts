import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { requireAuth } from '@interface/hooks/auth.hook'
import { createRoomController } from '@interface/factories/room.factory'
import { createGameController } from '@interface/factories/game.factory'
import {
  createRoomInputSchema,
  createRoomResponseSchema,
  discordPreviewResponseSchema,
  errorResponseSchema as errorResponse,
  gameBySlugResponseSchema,
  gameIdParamSchema,
  gameResponseSchema,
  gameSlugParamSchema,
  gamesCatalogQuerySchema,
  gamesCatalogResponseSchema,
  gamesQuerySchema,
  gamesResponseSchema,
  joinRoomResponseSchema,
  leaveRoomResponseSchema,
  myRoomsResponseSchema,
  popularGamesQuerySchema,
  popularGamesResponseSchema,
  roomCodeParamSchema,
  roomResponseSchema,
  roomsResponseSchema,
} from '@squadzr/schemas'

export async function roomRoutes(fastify: FastifyInstance): Promise<void> {
  const app = fastify.withTypeProvider<ZodTypeProvider>()
  const roomController = createRoomController(
    fastify.db,
    fastify.broadcaster,
    fastify.clock,
    fastify.discordPreviews,
    fastify.discordNotices.deliver
  )
  const gameController = createGameController(fastify.db, fastify.clock)

  app.get('/api/games', {
    schema: {
      tags: ['Games'],
      summary: 'Search games',
      description:
        'Returns Listed Games whose name or alias matches the search text, ignoring case, accents and punctuation, and tolerating an incomplete term or a wrong letter: 1 to 2 characters match by text only, 3 to 4 need a similarity of 0.7, 5 or more of 0.5. An exact name or alias comes first, then a name that starts with the text, one that contains it and the similar ones, ties by popularity. Without a usable search (absent, blank or only punctuation) it returns the Featured Games in featured order, then the other Listed Games by popularity. A search is at most 100 characters.',
      querystring: gamesQuerySchema,
      response: {
        200: gamesResponseSchema,
      },
    },
    handler: gameController.list.bind(gameController),
  })

  app.get('/api/games/popular', {
    schema: {
      tags: ['Games'],
      summary: 'List popular games',
      description:
        'Returns the Listed Games with the most Open Squads right now, ranked by open Squads, featured rank, popularity and name. On a quiet day the Featured Games fill the list. Each entry carries the open count, up to three most used tags and isCanonicalForSlug, which identifies the winner among Listed Games sharing a slug. Check the slug format separately before linking to a game page. The response includes the total of Listed Games.',
      querystring: popularGamesQuerySchema,
      response: {
        200: popularGamesResponseSchema,
      },
    },
    handler: gameController.popular.bind(gameController),
  })

  app.get('/api/games/catalog', {
    schema: {
      tags: ['Games'],
      summary: 'Browse the games catalog',
      description:
        'Returns a page of Listed Games. A game must pass every filter and the search, which matches as in GET /api/games. Without a sort, a usable search ranks by relevance and anything else by popularity; every order ends with name and id. A genre no game has, or an offset past the end, returns an empty page. Each entry carries the open Squad count and isCanonicalForSlug, which identifies the winner among Listed Games sharing a slug. The response includes the total of matching games and the total of Listed Games.',
      querystring: gamesCatalogQuerySchema,
      response: {
        200: gamesCatalogResponseSchema,
      },
    },
    handler: gameController.catalog.bind(gameController),
  })

  app.get('/api/games/slug/:slug', {
    schema: {
      tags: ['Games'],
      summary: 'Get a Listed Game by slug',
      description:
        'Returns the Listed Game matching the slug with its Open Squad count right now and up to three most used tags. When several Listed Games share a slug, the one with the highest popularity wins, breaking ties by lowest ID. `details` carries what the Catalog Import stored about the Game, with up to five similar games, and is absent until an import has detailed it. An unknown or delisted-only slug answers 404.',
      params: gameSlugParamSchema,
      response: {
        200: gameBySlugResponseSchema,
        400: errorResponse,
        404: errorResponse,
      },
    },
    handler: gameController.getBySlug.bind(gameController),
  })

  app.get('/api/games/:id', {
    schema: {
      tags: ['Games'],
      summary: 'Get game by ID',
      description: 'Returns a single game by its UUID.',
      params: gameIdParamSchema,
      response: {
        200: gameResponseSchema,
        404: errorResponse,
      },
    },
    handler: gameController.getById.bind(gameController),
  })

  app.get('/api/rooms', {
    schema: {
      tags: ['Rooms'],
      summary: 'List available rooms',
      description:
        'Returns the Open Rooms that can still be joined, as the public projection: no Discord invite and no roster. Ready Rooms and expired Open Rooms are absent.',
      response: {
        200: roomsResponseSchema,
      },
    },
    handler: roomController.list.bind(roomController),
  })

  app.get('/api/rooms/my', {
    schema: {
      tags: ['Rooms'],
      summary: 'Get my rooms',
      description:
        'Returns rooms created by or joined by the authenticated user, grouped into hosted and joined.',
      security: [{ session: [] }],
      response: {
        200: myRoomsResponseSchema,
        401: errorResponse,
      },
    },
    preHandler: requireAuth,
    handler: roomController.getMyRooms.bind(roomController),
  })

  app.get('/api/rooms/:code', {
    schema: {
      tags: ['Rooms'],
      summary: 'Get room by code',
      description:
        'Returns a specific room by its 6-character code. Authenticated members get the Discord invite and roster; everyone else gets the public projection for an Open Room. Ready Rooms answer only to their members during retention; expired rooms answer 404 to everyone.',
      params: roomCodeParamSchema,
      response: {
        200: roomResponseSchema,
        404: errorResponse,
      },
    },
    handler: roomController.getByCode.bind(roomController),
  })

  app.get('/api/rooms/:code/discord-preview', {
    schema: {
      tags: ['Rooms'],
      summary: 'Get the Discord server behind a Ready Room',
      description:
        'Returns the name, icon, backdrop and member counts of the Discord server the Ready Room invites to, read from Discord by the server and cached per invite: ten minutes for an invite found, one minute for an invalid or expired one, ten seconds when Discord is unreachable and up to ten seconds when it is rate limiting. The preview is null whenever Discord has nothing to show (invalid or expired invite, Discord down or rate limiting), so the caller falls back to the data of the Room itself. Only members of a Ready Room may ask. Requires authentication.',
      security: [{ session: [] }],
      params: roomCodeParamSchema,
      response: {
        200: discordPreviewResponseSchema,
        401: errorResponse,
        404: errorResponse,
        422: errorResponse,
      },
    },
    preHandler: requireAuth,
    handler: roomController.getDiscordPreview.bind(roomController),
  })

  app.post('/api/rooms', {
    schema: {
      tags: ['Rooms'],
      summary: 'Create a room',
      description:
        'Creates a new room and adds the authenticated user as host. The server asks Discord about the invite and stores the Voice Call (a voice or stage channel) it points to, never one sent by the client. An invite Discord does not know is refused with 422 INVALID_DISCORD_INVITE, and one whose channel is no Voice Call, or that has none, with 422 DISCORD_INVITE_NOT_VOICE_CALL. A Discord that cannot be asked (rate limiting, slow or down) is refused with 503 DISCORD_UNAVAILABLE, carrying retryAfterMs when Discord gave one: a room always has a call. Requires authentication.',
      security: [{ session: [] }],
      body: createRoomInputSchema,
      response: {
        201: createRoomResponseSchema,
        400: errorResponse,
        401: errorResponse,
        404: errorResponse,
        422: errorResponse,
        503: errorResponse,
      },
    },
    preHandler: requireAuth,
    handler: roomController.create.bind(roomController),
  })

  app.post('/api/rooms/:code/join', {
    schema: {
      tags: ['Rooms'],
      summary: 'Join a room',
      description:
        'Joins an existing Open Room by its code. The join verifies expiration, readiness and capacity in one transaction; a Ready Room rejects every Membership change. Requires authentication.',
      security: [{ session: [] }],
      params: roomCodeParamSchema,
      response: {
        200: joinRoomResponseSchema,
        401: errorResponse,
        404: errorResponse,
        422: errorResponse,
      },
    },
    preHandler: requireAuth,
    handler: roomController.join.bind(roomController),
  })

  app.post('/api/rooms/:code/leave', {
    schema: {
      tags: ['Rooms'],
      summary: 'Leave a room',
      description:
        'Leaves a room by its code. If the host leaves, the room is deleted. Requires authentication.',
      security: [{ session: [] }],
      params: roomCodeParamSchema,
      response: {
        200: leaveRoomResponseSchema,
        401: errorResponse,
        404: errorResponse,
        422: errorResponse,
      },
    },
    preHandler: requireAuth,
    handler: roomController.leave.bind(roomController),
  })
}
